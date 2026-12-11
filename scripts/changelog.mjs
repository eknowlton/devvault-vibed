#!/usr/bin/env node

/**
 * DevVault Changelog & Conventional Commit Utility
 *
 * Zero-dependency ESM script for:
 *  - Validating CHANGELOG.md format (Keep a Changelog v1.1.0 + SemVer)
 *  - Extracting release notes for a specific version/tag (for GitHub Releases)
 *  - Promoting [Unreleased] entries to a new versioned release section
 *  - Validating commit messages against Conventional Commits
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');
const DEFAULT_CHANGELOG_PATH = path.join(ROOT_DIR, 'CHANGELOG.md');
const DEFAULT_PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json');
const DEFAULT_APP_CHANGELOG_OUT_PATH = path.join(ROOT_DIR, 'src', 'data', 'changelogData.ts');
const REPO_URL = 'https://github.com/eknowlton/devvault-vibed';

export const ALLOWED_SUBSECTIONS = new Set([
  'Added',
  'Changed',
  'Deprecated',
  'Removed',
  'Fixed',
  'Security',
]);

export const COMMIT_TYPES = {
  feat: { section: 'Added', semver: 'minor', description: 'A new feature' },
  fix: { section: 'Fixed', semver: 'patch', description: 'A bug fix' },
  perf: { section: 'Changed', semver: 'patch', description: 'A performance improvement' },
  refactor: { section: 'Changed', semver: 'none', description: 'Code restructuring without behavior change' },
  security: { section: 'Security', semver: 'patch', description: 'A security fix or hardening change' },
  docs: { section: 'Changed', semver: 'none', description: 'Documentation-only changes' },
  style: { section: 'Changed', semver: 'none', description: 'Formatting or UI styling without logic changes' },
  test: { section: 'Changed', semver: 'none', description: 'Adding or updating tests' },
  build: { section: 'Changed', semver: 'none', description: 'Build system or dependency updates' },
  ci: { section: 'Changed', semver: 'none', description: 'CI/CD workflow configuration changes' },
  chore: { section: 'Changed', semver: 'none', description: 'Maintenance tasks or release prep' },
  revert: { section: 'Removed', semver: 'patch', description: 'Reverts a previous commit or feature' },
};

const VERSION_HEADING_RE = /^## \[(Unreleased|\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\](?: - (\d{4}-\d{2}-\d{2}))?$/;
const LINK_DEF_RE = /^\[([^\]]+)\]:\s+https?:\/\/\S+$/;
const COMMIT_HEADER_RE = /^([a-z]+)(?:\(([a-z0-9._/-]+)\))?(!)?:\s+(.+)$/;

/**
 * Strip an optional leading "v" from a version or tag string.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '');
}

/**
 * Parse CHANGELOG.md into structured sections and link definitions.
 * @param {string} content
 */
export function parseChangelog(content) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const sections = [];
  const links = new Map();
  let current = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const linkMatch = line.match(LINK_DEF_RE);
    if (linkMatch) {
      if (current) {
        sections.push({
          ...current,
          endLine: i,
          body: lines.slice(current.bodyStartLine, i).join('\n').trim(),
        });
        current = null;
      }
      links.set(linkMatch[1], line);
      continue;
    }

    if (line.startsWith('## ')) {
      if (current) {
        sections.push({
          ...current,
          endLine: i,
          body: lines.slice(current.bodyStartLine, i).join('\n').trim(),
        });
      }
      const match = line.match(VERSION_HEADING_RE);
      current = {
        headingLine: line,
        lineNumber: i + 1,
        validHeading: Boolean(match),
        version: match ? match[1] : null,
        date: match && match[2] ? match[2] : null,
        bodyStartLine: i + 1,
      };
    }
  }

  if (current) {
    sections.push({
      ...current,
      endLine: lines.length,
      body: lines.slice(current.bodyStartLine).join('\n').trim(),
    });
  }

  return { lines, sections, links };
}

/**
 * Validate CHANGELOG.md structure and return { valid, errors, sections }.
 * @param {string} content
 */
export function validateChangelog(content) {
  const errors = [];
  const { lines, sections, links } = parseChangelog(content);

  if (!lines.some((l) => l.trim() === '# Changelog')) {
    errors.push('Missing top-level "# Changelog" heading.');
  }

  if (sections.length === 0) {
    errors.push('No version sections (e.g. "## [Unreleased]" or "## [1.0.0] - YYYY-MM-DD") found.');
    return { valid: false, errors, sections };
  }

  if (sections[0].version !== 'Unreleased') {
    errors.push('The first version section must be "## [Unreleased]".');
  }

  const seenVersions = new Set();

  for (const sec of sections) {
    if (!sec.validHeading) {
      errors.push(`Line ${sec.lineNumber}: Invalid section heading "${sec.headingLine}". Expected "## [Unreleased]" or "## [X.Y.Z] - YYYY-MM-DD".`);
      continue;
    }

    if (seenVersions.has(sec.version)) {
      errors.push(`Line ${sec.lineNumber}: Duplicate version heading "[${sec.version}]".`);
    }
    seenVersions.add(sec.version);

    if (sec.version !== 'Unreleased' && !sec.date) {
      errors.push(`Line ${sec.lineNumber}: Release heading "[${sec.version}]" must include an ISO date (YYYY-MM-DD).`);
    }

    if (sec.version === 'Unreleased' && sec.date) {
      errors.push(`Line ${sec.lineNumber}: "[Unreleased]" heading must not include a release date.`);
    }

    if (!links.has(sec.version)) {
      errors.push(`Missing comparison link definition at bottom of CHANGELOG.md for "[${sec.version}]".`);
    }

    const bodyLines = sec.body ? sec.body.split('\n') : [];
    for (const bodyLine of bodyLines) {
      if (bodyLine.startsWith('### ')) {
        const sub = bodyLine.slice(4).trim();
        if (!ALLOWED_SUBSECTIONS.has(sub)) {
          errors.push(
            `Section "[${sec.version}]": Unsupported subsection "### ${sub}". Allowed: ${Array.from(ALLOWED_SUBSECTIONS).join(', ')}.`
          );
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    sections,
  };
}

/**
 * Extract release notes body for a tag/version from CHANGELOG.md.
 * @param {string} content
 * @param {string} targetTag
 * @param {{ fallbackUnreleased?: boolean }} [options]
 * @returns {{ found: boolean, sourceVersion: string | null, markdown: string }}
 */
export function extractReleaseNotes(content, targetTag, options = {}) {
  const { fallbackUnreleased = false } = options;
  const normalized = normalizeVersion(targetTag);
  const { sections } = parseChangelog(content);

  const exact = sections.find((s) => s.version && s.version.toLowerCase() === normalized.toLowerCase());
  if (exact && exact.body) {
    return {
      found: true,
      sourceVersion: exact.version,
      markdown: exact.body,
    };
  }

  if (fallbackUnreleased) {
    const unreleased = sections.find((s) => s.version === 'Unreleased');
    if (unreleased && unreleased.body) {
      return {
        found: true,
        sourceVersion: 'Unreleased',
        markdown: unreleased.body,
      };
    }
  }

  return {
    found: false,
    sourceVersion: null,
    markdown: '',
  };
}

/**
 * Promote [Unreleased] entries into a new versioned section and update comparison links.
 * @param {string} content
 * @param {string} targetVersion
 * @param {string} [releaseDate]
 * @returns {string}
 */
export function promoteUnreleased(content, targetVersion, releaseDate = new Date().toISOString().slice(0, 10)) {
  const version = normalizeVersion(targetVersion);
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`Invalid SemVer version "${targetVersion}". Expected format X.Y.Z.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) {
    throw new Error(`Invalid release date "${releaseDate}". Expected YYYY-MM-DD.`);
  }

  const parsed = parseChangelog(content);
  const unreleased = parsed.sections.find((s) => s.version === 'Unreleased');
  if (!unreleased) {
    throw new Error('CHANGELOG.md does not contain an "## [Unreleased]" section.');
  }
  if (!unreleased.body) {
    throw new Error('Cannot cut a release: "## [Unreleased]" section is empty.');
  }
  if (parsed.sections.some((s) => s.version === version)) {
    throw new Error(`Version "[${version}]" already exists in CHANGELOG.md.`);
  }

  const lines = [...parsed.lines];
  const prevRelease = parsed.sections.find((s) => s.version && s.version !== 'Unreleased');

  const replacementHeader = [
    '## [Unreleased]',
    '',
    `## [${version}] - ${releaseDate}`,
  ];

  // Replace "## [Unreleased]" line with empty Unreleased + new versioned heading
  lines.splice(unreleased.lineNumber - 1, 1, ...replacementHeader);

  // Update link definitions at bottom
  const filteredLines = lines.filter((l) => !LINK_DEF_RE.test(l));
  while (filteredLines.length > 0 && filteredLines[filteredLines.length - 1].trim() === '') {
    filteredLines.pop();
  }

  const newLinks = [
    `[Unreleased]: ${REPO_URL}/compare/v${version}...HEAD`,
    prevRelease
      ? `[${version}]: ${REPO_URL}/compare/v${prevRelease.version}...v${version}`
      : `[${version}]: ${REPO_URL}/releases/tag/v${version}`,
  ];

  for (const sec of parsed.sections) {
    if (sec.version && sec.version !== 'Unreleased') {
      const existing = parsed.links.get(sec.version);
      if (existing) {
        newLinks.push(existing);
      }
    }
  }

  return `${filteredLines.join('\n')}\n\n${newLinks.join('\n')}\n`;
}

/**
 * Generate the TypeScript module bundling CHANGELOG.md and current package version for the app UI.
 * @param {string} changelogContent
 * @param {string} appVersion
 * @returns {string}
 */
export function buildAppChangelogData(changelogContent, appVersion) {
  const cleanVersion = normalizeVersion(appVersion) || '0.0.0';
  const normalizedMarkdown = String(changelogContent || '').replace(/\r\n/g, '\n');
  return [
    '// Auto-generated by `npm run changelog:sync` from CHANGELOG.md and package.json.',
    '// Do not edit manually; run `npm run changelog:sync` after updating CHANGELOG.md.',
    '',
    `export const BUNDLED_APP_VERSION = ${JSON.stringify(cleanVersion)};`,
    `export const BUNDLED_CHANGELOG_MARKDOWN = ${JSON.stringify(normalizedMarkdown)};`,
    '',
  ].join('\n');
}

/**
 * Sync CHANGELOG.md and package.json version into src/data/changelogData.ts.
 * @param {{ changelogPath?: string, packageJsonPath?: string, outPath?: string }} [options]
 * @returns {{ outPath: string, version: string }}
 */
export function syncAppChangelog(options = {}) {
  const changelogPath = options.changelogPath || DEFAULT_CHANGELOG_PATH;
  const packageJsonPath = options.packageJsonPath || DEFAULT_PACKAGE_JSON_PATH;
  const outPath = options.outPath || DEFAULT_APP_CHANGELOG_OUT_PATH;

  const changelogContent = fs.readFileSync(changelogPath, 'utf8');
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  const version = normalizeVersion(pkg.version) || '0.0.0';
  const output = buildAppChangelogData(changelogContent, version);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, output, 'utf8');

  return { outPath, version };
}

/**
 * Validate a commit message against Conventional Commits format.
 * @param {string} rawMessage
 * @returns {{ valid: boolean, skipped?: boolean, type?: string, scope?: string | null, breaking?: boolean, description?: string, changelogSection?: string, error?: string }}
 */
export function validateCommitMessage(rawMessage) {
  const cleanedLines = String(rawMessage || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !line.startsWith('#'));

  const header = (cleanedLines[0] || '').trim();

  if (!header) {
    return { valid: false, error: 'Commit message header cannot be empty.' };
  }

  if (/^(Merge |Revert "|fixup! |squash! )/.test(header)) {
    return { valid: true, skipped: true };
  }

  const match = header.match(COMMIT_HEADER_RE);
  if (!match) {
    return {
      valid: false,
      error:
        `Invalid Conventional Commit header: "${header}".\n` +
        `Expected: <type>(<optional scope>)<!>: <description>\n` +
        `Allowed types: ${Object.keys(COMMIT_TYPES).join(', ')}`,
    };
  }

  const [, type, scope = null, bang, description] = match;
  if (!Object.prototype.hasOwnProperty.call(COMMIT_TYPES, type)) {
    return {
      valid: false,
      error: `Unknown commit type "${type}". Allowed types: ${Object.keys(COMMIT_TYPES).join(', ')}`,
    };
  }

  if (description.length < 3) {
    return {
      valid: false,
      error: 'Commit description must be at least 3 characters long.',
    };
  }

  const hasBreakingFooter = cleanedLines.slice(1).some((l) => /^BREAKING[ -]CHANGE:\s+\S+/.test(l));
  const breaking = Boolean(bang) || hasBreakingFooter;

  return {
    valid: true,
    type,
    scope,
    breaking,
    description,
    changelogSection: COMMIT_TYPES[type].section,
  };
}

function parseCliArgs(argv) {
  const positional = [];
  const flags = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }

  return { positional, flags };
}

function printUsage() {
  console.log(`Usage: node scripts/changelog.mjs <command> [options]

Commands:
  validate                                  Validate CHANGELOG.md structure and links
  sync [--out <file>]                       Sync CHANGELOG.md & version into app bundle data
  extract <tag-or-version> [--out <file>]   Extract release notes for a tag or version
          [--fallback-unreleased] [--allow-empty]
  release <version> [--date YYYY-MM-DD]     Promote [Unreleased] entries to a new release
  check-commit <message-or-file>            Validate a Conventional Commit message
`);
}

function runCli() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const [command, ...rest] = positional;
  const changelogPath = flags.file ? path.resolve(String(flags.file)) : DEFAULT_CHANGELOG_PATH;

  if (!command || flags.help) {
    printUsage();
    process.exit(command ? 0 : 1);
  }

  if (command === 'validate') {
    if (!fs.existsSync(changelogPath)) {
      console.error(`CHANGELOG not found at ${changelogPath}`);
      process.exit(1);
    }
    const content = fs.readFileSync(changelogPath, 'utf8');
    const result = validateChangelog(content);
    if (!result.valid) {
      console.error('CHANGELOG.md validation failed:');
      for (const err of result.errors) {
        console.error(`  - ${err}`);
      }
      process.exit(1);
    }
    console.log(`✔ CHANGELOG.md valid (${result.sections.length} sections verified).`);
    return;
  }

  if (command === 'extract') {
    const target = rest[0];
    if (!target) {
      console.error('Missing required argument: <tag-or-version>');
      process.exit(1);
    }
    if (!fs.existsSync(changelogPath)) {
      console.error(`CHANGELOG not found at ${changelogPath}`);
      process.exit(1);
    }
    const content = fs.readFileSync(changelogPath, 'utf8');
    const extracted = extractReleaseNotes(content, target, {
      fallbackUnreleased: Boolean(flags['fallback-unreleased']),
    });

    if (!extracted.found && !flags['allow-empty']) {
      console.error(`No changelog section found for "${target}".`);
      process.exit(1);
    }

    const outputText = extracted.found ? `${extracted.markdown}\n` : '';
    if (flags.out) {
      const outPath = path.resolve(String(flags.out));
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, outputText, 'utf8');
      console.log(
        extracted.found
          ? `✔ Extracted [${extracted.sourceVersion}] notes to ${outPath}`
          : `ℹ No changelog section found for "${target}"; wrote empty file to ${outPath}`
      );
    } else {
      process.stdout.write(outputText);
    }
    return;
  }

  if (command === 'release') {
    const targetVersion = rest[0];
    if (!targetVersion) {
      console.error('Missing required argument: <version> (e.g. 1.3.0)');
      process.exit(1);
    }
    if (!fs.existsSync(changelogPath)) {
      console.error(`CHANGELOG not found at ${changelogPath}`);
      process.exit(1);
    }
    const content = fs.readFileSync(changelogPath, 'utf8');
    const releaseDate = flags.date ? String(flags.date) : new Date().toISOString().slice(0, 10);
    const updated = promoteUnreleased(content, targetVersion, releaseDate);
    fs.writeFileSync(changelogPath, updated, 'utf8');
    console.log(`✔ Promoted [Unreleased] to [${normalizeVersion(targetVersion)}] - ${releaseDate} in ${changelogPath}`);
    if (changelogPath === DEFAULT_CHANGELOG_PATH) {
      const synced = syncAppChangelog({ changelogPath });
      console.log(`✔ Synced bundled app changelog to ${synced.outPath}`);
    }
    return;
  }

  if (command === 'sync') {
    if (!fs.existsSync(changelogPath)) {
      console.error(`CHANGELOG not found at ${changelogPath}`);
      process.exit(1);
    }
    const outPath = flags.out ? path.resolve(String(flags.out)) : DEFAULT_APP_CHANGELOG_OUT_PATH;
    const synced = syncAppChangelog({ changelogPath, outPath });
    console.log(`✔ Synced CHANGELOG.md (v${synced.version}) to ${synced.outPath}`);
    return;
  }

  if (command === 'check-commit') {
    const input = rest[0];
    if (!input) {
      console.error('Missing required argument: <message-or-file>');
      process.exit(1);
    }
    const resolved = path.resolve(input);
    const message = fs.existsSync(resolved) && fs.statSync(resolved).isFile()
      ? fs.readFileSync(resolved, 'utf8')
      : input;

    const result = validateCommitMessage(message);
    if (!result.valid) {
      console.error(`✖ ${result.error}`);
      process.exit(1);
    }
    if (result.skipped) {
      console.log('✔ Commit check skipped for merge/revert/fixup commit.');
    } else {
      console.log(
        `✔ Valid Conventional Commit (${result.type}${result.scope ? `(${result.scope})` : ''}${result.breaking ? '!' : ''}) -> CHANGELOG section: ${result.changelogSection}`
      );
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  printUsage();
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runCli();
}
