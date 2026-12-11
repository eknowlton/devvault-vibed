import {
  BUNDLED_APP_VERSION,
  BUNDLED_CHANGELOG_MARKDOWN,
} from '../data/changelogData';

export const GITHUB_REPO_URL = 'https://github.com/eknowlton/devvault-vibed';
export const GITHUB_CHANGELOG_URL = `${GITHUB_REPO_URL}/blob/master/CHANGELOG.md`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

export interface ChangelogSubsection {
  title: string;
  items: string[];
}

export interface ChangelogReleaseSection {
  version: string;
  date: string | null;
  isUnreleased: boolean;
  compareUrl: string | null;
  subsections: ChangelogSubsection[];
  totalItems: number;
  rawBody: string;
}

export interface ParsedChangelog {
  currentVersion: string;
  exactVersionMatch: boolean;
  focusedSection: ChangelogReleaseSection | null;
  newerOrUnreleasedSections: ChangelogReleaseSection[];
  previousSections: ChangelogReleaseSection[];
  sections: ChangelogReleaseSection[];
}

export interface InlineMarkdownToken {
  type: 'text' | 'code' | 'bold' | 'link';
  content: string;
  url?: string;
}

const VERSION_HEADING_RE =
  /^## \[(Unreleased|\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\](?: - (\d{4}-\d{2}-\d{2}))?$/;
const LINK_DEF_RE = /^\[([^\]]+)\]:\s+(https?:\/\/\S+)$/;

/**
 * Strip an optional leading "v" from a version string.
 */
export function normalizeAppVersion(raw?: string | null): string {
  return String(raw || '').trim().replace(/^v/i, '');
}

/**
 * Resolve the active application version, preferring the live Electron runtime version when available.
 */
export function resolveRunningVersion(
  runtimeVersion?: string | null,
  bundledVersion: string = BUNDLED_APP_VERSION
): string {
  return (
    normalizeAppVersion(runtimeVersion) ||
    normalizeAppVersion(bundledVersion) ||
    '0.0.0'
  );
}

function parseSectionBody(body: string): ChangelogSubsection[] {
  const lines = body.split('\n');
  const subsections: ChangelogSubsection[] = [];
  let currentSub: ChangelogSubsection | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('### ')) {
      currentSub = {
        title: trimmed.slice(4).trim(),
        items: [],
      };
      subsections.push(currentSub);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const itemText = trimmed.replace(/^[-*]\s+/, '').trim();
      if (!currentSub) {
        currentSub = { title: 'Changes', items: [] };
        subsections.push(currentSub);
      }
      currentSub.items.push(itemText);
      continue;
    }

    // Indented continuation line for the previous bullet item
    if (currentSub && currentSub.items.length > 0 && /^\s+/.test(rawLine)) {
      const lastIdx = currentSub.items.length - 1;
      currentSub.items[lastIdx] = `${currentSub.items[lastIdx]} ${trimmed}`;
    }
  }

  return subsections.filter((sub) => sub.items.length > 0);
}

interface RawChangelogSection {
  version: string;
  date: string | null;
  isUnreleased: boolean;
  bodyStartLine: number;
  endLine: number;
}

/**
 * Parse CHANGELOG.md markdown into structured sections and group them around the active app version.
 */
export function parseChangelogMarkdown(
  markdown: string = BUNDLED_CHANGELOG_MARKDOWN,
  currentVersion: string = BUNDLED_APP_VERSION
): ParsedChangelog {
  const normalizedVersion = resolveRunningVersion(currentVersion);
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');

  const rawSections: RawChangelogSection[] = [];
  const links = new Map<string, string>();
  let current: {
    version: string;
    date: string | null;
    isUnreleased: boolean;
    bodyStartLine: number;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const linkMatch = line.match(LINK_DEF_RE);
    if (linkMatch) {
      if (current) {
        rawSections.push({ ...current, endLine: i });
        current = null;
      }
      links.set(linkMatch[1], linkMatch[2]);
      continue;
    }

    if (line.startsWith('## ')) {
      const match = line.match(VERSION_HEADING_RE);
      if (current) {
        rawSections.push({ ...current, endLine: i });
      }
      if (match) {
        current = {
          version: match[1],
          date: match[2] || null,
          isUnreleased: match[1] === 'Unreleased',
          bodyStartLine: i + 1,
        };
      } else {
        current = null;
      }
    }
  }

  if (current) {
    rawSections.push({ ...current, endLine: lines.length });
  }

  const sections: ChangelogReleaseSection[] = rawSections.map((sec) => {
    const rawBody = lines.slice(sec.bodyStartLine, sec.endLine).join('\n').trim();
    const subsections = parseSectionBody(rawBody);
    const totalItems = subsections.reduce((sum, sub) => sum + sub.items.length, 0);
    return {
      version: sec.version,
      date: sec.date,
      isUnreleased: sec.isUnreleased,
      compareUrl: links.get(sec.version) || null,
      subsections,
      totalItems,
      rawBody,
    };
  });

  const exactIdx = sections.findIndex(
    (s) => !s.isUnreleased && s.version.toLowerCase() === normalizedVersion.toLowerCase()
  );

  let focusedIdx = exactIdx;
  const exactVersionMatch = exactIdx !== -1;

  if (focusedIdx === -1) {
    const firstNonEmptyReleasedIdx = sections.findIndex(
      (s) => !s.isUnreleased && s.totalItems > 0
    );
    const firstNonEmptyUnreleasedIdx = sections.findIndex(
      (s) => s.isUnreleased && s.totalItems > 0
    );
    focusedIdx =
      firstNonEmptyUnreleasedIdx !== -1
        ? firstNonEmptyUnreleasedIdx
        : firstNonEmptyReleasedIdx !== -1
          ? firstNonEmptyReleasedIdx
          : sections.length > 0
            ? 0
            : -1;
  }

  const focusedSection = focusedIdx !== -1 ? sections[focusedIdx] : null;
  const newerOrUnreleasedSections =
    focusedIdx > 0
      ? sections.slice(0, focusedIdx).filter((s) => s.totalItems > 0)
      : [];
  const previousSections =
    focusedIdx !== -1
      ? sections.slice(focusedIdx + 1).filter((s) => s.totalItems > 0)
      : [];

  return {
    currentVersion: normalizedVersion,
    exactVersionMatch,
    focusedSection,
    newerOrUnreleasedSections,
    previousSections,
    sections,
  };
}

/**
 * Parse inline markdown (`code`, **bold**, and [label](url)) into renderable tokens.
 */
export function parseInlineMarkdown(text: string): InlineMarkdownToken[] {
  const tokens: InlineMarkdownToken[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({
        type: 'text',
        content: text.slice(lastIndex, match.index),
      });
    }

    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push({
        type: 'code',
        content: token.slice(1, -1),
      });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push({
        type: 'bold',
        content: token.slice(2, -2),
      });
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        tokens.push({
          type: 'link',
          content: linkMatch[1],
          url: linkMatch[2],
        });
      } else {
        tokens.push({ type: 'text', content: token });
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push({
      type: 'text',
      content: text.slice(lastIndex),
    });
  }

  return tokens.length > 0 ? tokens : [{ type: 'text', content: text }];
}
