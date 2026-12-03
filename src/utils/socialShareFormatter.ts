export interface TwitterCodeShareOptions {
  title: string;
  filename?: string;
  language?: string;
  description?: string;
  code: string;
  hashtags?: string[];
}

export interface TwitterTerminalShareOptions {
  title: string;
  prompt: string;
  command: string;
  output?: string;
  comment?: string;
  hashtags?: string[];
}

const TWITTER_MAX_CHARS = 280;
const LINKEDIN_MAX_CHARS = 2800;

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 1) return text.slice(0, maxLength);
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

function normalizeHashtag(tag: string): string {
  return tag.replace(/[^a-zA-Z0-9_]/g, '');
}

/**
 * Formats a code snippet for plain-text social feeds (no Markdown ``` fences,
 * since X and LinkedIn render them literally).
 */
export function formatPlainCodeSnippet(options: {
  title: string;
  filename?: string;
  language?: string;
  description?: string;
  code: string;
  maxLength: number;
}): string {
  const label = options.filename ? `${options.title} (${options.filename})` : options.title;
  const header = `📄 ${label}`;
  const desc = options.description?.trim() ? `\n💡 ${options.description.trim()}` : '';
  const prefix = `${header}${desc}\n\n`;

  const remaining = options.maxLength - prefix.length;
  const cleanCode = options.code.replace(/\r\n/g, '\n').trim();

  if (remaining <= 10) {
    return truncateText(`${header}${desc}`, options.maxLength);
  }

  return `${prefix}${truncateText(cleanCode, remaining)}`;
}

/**
 * Formats a terminal command + output for plain-text social feeds.
 */
export function formatPlainTerminalSnippet(options: {
  title: string;
  prompt: string;
  command: string;
  output?: string;
  comment?: string;
  maxLength: number;
}): string {
  const header = `⚡ ${options.title}`;
  const commentLine = options.comment?.trim() ? `# ${options.comment.trim()}\n` : '';
  const cmdLine = `${options.prompt.trim()} ${options.command.trim()}`.trim();
  const cleanOutput = options.output?.trim() || '';

  const base = `${header}\n\n${commentLine}${cmdLine}`;
  if (!cleanOutput) {
    return truncateText(base, options.maxLength);
  }

  const withOutputPrefix = `${base}\n\n`;
  const remainingForOutput = options.maxLength - withOutputPrefix.length;
  if (remainingForOutput <= 8) {
    return truncateText(base, options.maxLength);
  }

  return `${withOutputPrefix}${truncateText(cleanOutput, remainingForOutput)}`;
}

/**
 * Builds an X / Twitter Web Intent URL with proper query parameters (`text`, `hashtags`)
 * and 280-character budget enforcement.
 */
export function buildTwitterShareUrl(text: string, hashtags: string[] = []): string {
  const cleanTags = hashtags.map(normalizeHashtag).filter(Boolean);
  const hashtagSuffixLength = cleanTags.reduce((sum, tag) => sum + tag.length + 2, 0); // " #tag"
  const maxTextLength = Math.max(40, TWITTER_MAX_CHARS - hashtagSuffixLength);

  const params = new URLSearchParams({
    text: truncateText(text, maxTextLength),
  });
  if (cleanTags.length > 0) {
    params.set('hashtags', cleanTags.join(','));
  }
  return `https://x.com/intent/tweet?${params.toString()}`;
}

/**
 * Builds a LinkedIn feed share URL (`shareActive=true&text=...`) that pre-fills
 * the post composer instead of the deprecated `share-offsite` `summary` param.
 */
export function buildLinkedInShareUrl(text: string, hashtags: string[] = []): string {
  const cleanTags = hashtags.map(normalizeHashtag).filter(Boolean);
  const tagLine = cleanTags.length > 0 ? `\n\n${cleanTags.map((t) => `#${t}`).join(' ')}` : '';
  const maxBodyLength = Math.max(100, LINKEDIN_MAX_CHARS - tagLine.length);
  const body = `${truncateText(text, maxBodyLength)}${tagLine}`;

  const params = new URLSearchParams({
    shareActive: 'true',
    text: body,
  });
  return `https://www.linkedin.com/feed/?${params.toString()}`;
}

export function buildTwitterCodeShareUrl(options: TwitterCodeShareOptions): string {
  const tags = options.hashtags ?? ['DevVault', options.language || 'Coding', 'WebDev'];
  const cleanTags = tags.map(normalizeHashtag).filter(Boolean);
  const hashtagSuffixLength = cleanTags.reduce((sum, tag) => sum + tag.length + 2, 0);
  const maxLength = Math.max(40, TWITTER_MAX_CHARS - hashtagSuffixLength);

  const text = formatPlainCodeSnippet({ ...options, maxLength });
  return buildTwitterShareUrl(text, cleanTags);
}

export function buildLinkedInCodeShareUrl(options: TwitterCodeShareOptions): string {
  const tags = options.hashtags ?? ['DevVault', options.language || 'Coding', 'SoftwareEngineering'];
  const cleanTags = tags.map(normalizeHashtag).filter(Boolean);
  const tagLineLength = cleanTags.reduce((sum, tag) => sum + tag.length + 2, 2);
  const maxLength = Math.max(100, LINKEDIN_MAX_CHARS - tagLineLength);

  const text = formatPlainCodeSnippet({ ...options, maxLength });
  return buildLinkedInShareUrl(text, cleanTags);
}

export function buildTwitterTerminalShareUrl(options: TwitterTerminalShareOptions): string {
  const tags = options.hashtags ?? ['DevVault', 'Terminal', 'CLI'];
  const cleanTags = tags.map(normalizeHashtag).filter(Boolean);
  const hashtagSuffixLength = cleanTags.reduce((sum, tag) => sum + tag.length + 2, 0);
  const maxLength = Math.max(40, TWITTER_MAX_CHARS - hashtagSuffixLength);

  const text = formatPlainTerminalSnippet({ ...options, maxLength });
  return buildTwitterShareUrl(text, cleanTags);
}

export function buildLinkedInTerminalShareUrl(options: TwitterTerminalShareOptions): string {
  const tags = options.hashtags ?? ['DevVault', 'Terminal', 'CLI'];
  const cleanTags = tags.map(normalizeHashtag).filter(Boolean);
  const tagLineLength = cleanTags.reduce((sum, tag) => sum + tag.length + 2, 2);
  const maxLength = Math.max(100, LINKEDIN_MAX_CHARS - tagLineLength);

  const text = formatPlainTerminalSnippet({ ...options, maxLength });
  return buildLinkedInShareUrl(text, cleanTags);
}
