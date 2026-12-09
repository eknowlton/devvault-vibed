import { type AppEnvironment } from '../types/environment';

export type EnvFormatId =
  | 'dotenv'
  | 'shell'
  | 'json'
  | 'yaml'
  | 'toml'
  | 'powershell'
  | 'devvault-json';

export interface EnvFormatSpec {
  id: EnvFormatId;
  label: string;
  shortLabel: string;
  extension: string;
  mimeType: string;
  description: string;
  supportsComments: boolean;
}

export const ENV_FORMAT_SPECS: Record<EnvFormatId, EnvFormatSpec> = {
  dotenv: {
    id: 'dotenv',
    label: '.env (Dotenv)',
    shortLabel: '.env',
    extension: 'env',
    mimeType: 'text/plain;charset=utf-8',
    description: 'Standard KEY=VALUE format for Docker, Node, Python, and 12-factor apps',
    supportsComments: true,
  },
  shell: {
    id: 'shell',
    label: 'Shell (export)',
    shortLabel: 'Shell .sh',
    extension: 'sh',
    mimeType: 'text/x-shellscript;charset=utf-8',
    description: 'POSIX/Bash script with export KEY=\'value\' statements',
    supportsComments: true,
  },
  json: {
    id: 'json',
    label: 'JSON (Key-Value)',
    shortLabel: 'JSON',
    extension: 'json',
    mimeType: 'application/json;charset=utf-8',
    description: 'Flat JSON object mapping variable names to string values',
    supportsComments: false,
  },
  yaml: {
    id: 'yaml',
    label: 'YAML',
    shortLabel: 'YAML',
    extension: 'yaml',
    mimeType: 'application/x-yaml;charset=utf-8',
    description: 'YAML key-value map compatible with Kubernetes & Docker Compose',
    supportsComments: true,
  },
  toml: {
    id: 'toml',
    label: 'TOML',
    shortLabel: 'TOML',
    extension: 'toml',
    mimeType: 'application/toml;charset=utf-8',
    description: 'TOML configuration format used by Wrangler, Fly.io, and Cargo',
    supportsComments: true,
  },
  powershell: {
    id: 'powershell',
    label: 'PowerShell (.ps1)',
    shortLabel: 'PowerShell',
    extension: 'ps1',
    mimeType: 'text/plain;charset=utf-8',
    description: 'Windows PowerShell $env:KEY = "value" environment script',
    supportsComments: true,
  },
  'devvault-json': {
    id: 'devvault-json',
    label: 'DevVault Profile',
    shortLabel: 'DevVault',
    extension: 'devvault-env.json',
    mimeType: 'application/json;charset=utf-8',
    description: 'Full DevVault environment profile preserving name, color, and description',
    supportsComments: false,
  },
};

export const ENV_FORMAT_LIST: readonly EnvFormatSpec[] = [
  ENV_FORMAT_SPECS.dotenv,
  ENV_FORMAT_SPECS.shell,
  ENV_FORMAT_SPECS.json,
  ENV_FORMAT_SPECS.yaml,
  ENV_FORMAT_SPECS.toml,
  ENV_FORMAT_SPECS.powershell,
  ENV_FORMAT_SPECS['devvault-json'],
];

export type RedactionMode = 'none' | 'empty' | 'placeholder';

export interface EnvExportOptions {
  includeHeader?: boolean;
  redactionMode?: RedactionMode;
  selectedKeys?: string[];
  quoteAll?: boolean;
  sortKeys?: boolean;
  name?: string;
  description?: string;
  color?: string;
}

export interface ParsedEnvironmentProfile {
  name?: string;
  color?: string;
  description?: string;
  variables: Record<string, string>;
}

export interface ParsedEnvironmentResult {
  success: boolean;
  detectedFormat: EnvFormatId;
  environments: ParsedEnvironmentProfile[];
  variables: Record<string, string>;
  warnings: string[];
  error?: string;
}

export interface ConvertEnvironmentResult {
  success: boolean;
  sourceFormat: EnvFormatId;
  targetFormat: EnvFormatId;
  output: string;
  variableCount: number;
  warnings: string[];
  error?: string;
}

const SENSITIVE_KEY_PATTERN =
  /(secret|password|passwd|pwd|token|api[_-]?key|private[_-]?key|access[_-]?key|auth|credential|cert|dsn|connection[_-]?string|webhook|signing)/i;

/**
 * Heuristic check to flag environment variable names that likely hold secrets.
 */
export function isLikelySensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key.trim());
}

/**
 * Builds a clean download filename for an exported environment.
 */
export function buildEnvironmentFilename(
  envName: string,
  format: EnvFormatId,
  options?: { redacted?: boolean }
): string {
  const slug =
    (envName || 'environment')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'environment';

  const suffix = options?.redacted ? '.example' : '';
  if (format === 'dotenv') {
    return `${slug}${suffix}.env`;
  }
  if (format === 'devvault-json') {
    return `${slug}${suffix}.devvault-env.json`;
  }
  return `${slug}${suffix}.env.${ENV_FORMAT_SPECS[format].extension}`;
}

function getFilteredEntries(
  variables: Record<string, string>,
  options: EnvExportOptions = {}
): [string, string][] {
  const selectedSet = options.selectedKeys ? new Set(options.selectedKeys) : null;
  let entries = Object.entries(variables).filter(([k]) => {
    const trimmed = k.trim();
    if (!trimmed) return false;
    if (selectedSet && !selectedSet.has(k) && !selectedSet.has(trimmed)) return false;
    return true;
  });

  if (options.sortKeys) {
    entries = [...entries].sort(([a], [b]) => a.localeCompare(b));
  }

  return entries.map(([k, v]) => {
    const key = k.trim();
    const rawVal = v === undefined || v === null ? '' : String(v);
    if (options.redactionMode === 'empty') {
      return [key, ''];
    }
    if (options.redactionMode === 'placeholder') {
      return [key, `{{${key}}}`];
    }
    return [key, rawVal];
  });
}

function formatDotenvValue(value: string, quoteAll = false): string {
  const needsQuotes =
    quoteAll ||
    value.includes('\n') ||
    value.includes('\r') ||
    value.includes(' ') ||
    value.includes('\t') ||
    value.includes('#') ||
    value.includes('"') ||
    value.includes("'") ||
    value.includes('$') ||
    value.includes('=');

  if (!needsQuotes) {
    return value;
  }

  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return `"${escaped}"`;
}

function formatShellSingleQuoted(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function formatYamlString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function formatTomlString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function formatPowerShellString(value: string): string {
  const escaped = value
    .replace(/`/g, '``')
    .replace(/\$/g, '`$')
    .replace(/"/g, '`"')
    .replace(/\r/g, '`r')
    .replace(/\n/g, '`n')
    .replace(/\t/g, '`t');
  return `"${escaped}"`;
}

/**
 * Formats an environment's variables into the requested target format.
 */
export function formatVariables(
  variables: Record<string, string>,
  format: EnvFormatId,
  options: EnvExportOptions = {}
): string {
  const entries = getFilteredEntries(variables, options);
  const includeHeader = options.includeHeader !== false;
  const envLabel = options.name?.trim() || 'DevVault Environment';

  switch (format) {
    case 'dotenv': {
      const lines: string[] = [];
      if (includeHeader) {
        lines.push(`# DevVault Environment: ${envLabel}`);
        if (options.description?.trim()) {
          lines.push(`# ${options.description.trim()}`);
        }
      }
      for (const [key, val] of entries) {
        lines.push(`${key}=${formatDotenvValue(val, Boolean(options.quoteAll))}`);
      }
      return lines.join('\n');
    }

    case 'shell': {
      const lines: string[] = [];
      if (includeHeader) {
        lines.push('#!/usr/bin/env bash');
        lines.push(`# DevVault Environment: ${envLabel}`);
        if (options.description?.trim()) {
          lines.push(`# ${options.description.trim()}`);
        }
      }
      for (const [key, val] of entries) {
        lines.push(`export ${key}=${formatShellSingleQuoted(val)}`);
      }
      return lines.join('\n');
    }

    case 'json': {
      const obj: Record<string, string> = {};
      for (const [key, val] of entries) {
        obj[key] = val;
      }
      return JSON.stringify(obj, null, 2);
    }

    case 'yaml': {
      const lines: string[] = [];
      if (includeHeader) {
        lines.push(`# DevVault Environment: ${envLabel}`);
        if (options.description?.trim()) {
          lines.push(`# ${options.description.trim()}`);
        }
      }
      for (const [key, val] of entries) {
        const safeKey = /^[A-Za-z0-9_.-]+$/.test(key) ? key : formatYamlString(key);
        lines.push(`${safeKey}: ${formatYamlString(val)}`);
      }
      return lines.join('\n');
    }

    case 'toml': {
      const lines: string[] = [];
      if (includeHeader) {
        lines.push(`# DevVault Environment: ${envLabel}`);
        if (options.description?.trim()) {
          lines.push(`# ${options.description.trim()}`);
        }
      }
      for (const [key, val] of entries) {
        const safeKey = /^[A-Za-z0-9_-]+$/.test(key) ? key : formatTomlString(key);
        lines.push(`${safeKey} = ${formatTomlString(val)}`);
      }
      return lines.join('\n');
    }

    case 'powershell': {
      const lines: string[] = [];
      if (includeHeader) {
        lines.push(`# DevVault Environment: ${envLabel}`);
        if (options.description?.trim()) {
          lines.push(`# ${options.description.trim()}`);
        }
      }
      for (const [key, val] of entries) {
        lines.push(`$env:${key} = ${formatPowerShellString(val)}`);
      }
      return lines.join('\n');
    }

    case 'devvault-json': {
      const obj: Record<string, string> = {};
      for (const [key, val] of entries) {
        obj[key] = val;
      }
      const profile = {
        format: 'devvault-environment',
        version: 1,
        name: envLabel,
        color: options.color || '#3fb950',
        description: options.description || '',
        variables: obj,
      };
      return JSON.stringify(profile, null, 2);
    }
  }
}

/**
 * Formats an AppEnvironment object into any supported format.
 */
export function formatEnvironment(
  env: Pick<AppEnvironment, 'name' | 'color' | 'description' | 'variables'>,
  format: EnvFormatId,
  options: EnvExportOptions = {}
): string {
  return formatVariables(env.variables, format, {
    ...options,
    name: options.name ?? env.name,
    color: options.color ?? env.color,
    description: options.description ?? env.description,
  });
}

/**
 * Formats multiple AppEnvironment records as a portable DevVault profile array JSON.
 */
export function formatEnvironmentsBundleJson(environments: AppEnvironment[]): string {
  return JSON.stringify(
    {
      format: 'devvault-environment-bundle',
      version: 1,
      exportedAt: Date.now(),
      environments: environments.map((e) => ({
        id: e.id,
        name: e.name,
        color: e.color,
        description: e.description || '',
        variables: { ...e.variables },
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      })),
    },
    null,
    2
  );
}

/**
 * Strips unquoted inline comments (` # ...`) while preserving URL fragments (`http://host#hash`).
 */
function stripInlineComment(raw: string): string {
  const match = raw.match(/\s+#/);
  if (match && match.index !== undefined) {
    return raw.slice(0, match.index).trimEnd();
  }
  return raw.trim();
}

function unescapeDoubleQuoted(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') {
        out += '\n';
        i++;
      } else if (next === 'r') {
        out += '\r';
        i++;
      } else if (next === 't') {
        out += '\t';
        i++;
      } else if (next === '"' || next === '\\' || next === '$') {
        out += next;
        i++;
      } else {
        out += ch + next;
        i++;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function unescapePowerShellDoubleQuoted(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '`' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else out += next;
      i++;
    } else {
      out += ch;
    }
  }
  return out;
}

function parseQuotedOrUnquotedScalar(raw: string, style: 'dotenv' | 'yaml' | 'toml' | 'shell' | 'powershell'): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('"')) {
    // Find matching unescaped closing quote
    const escapeChar = style === 'powershell' ? '`' : '\\';
    let endIdx = -1;
    for (let i = 1; i < trimmed.length; i++) {
      if (trimmed[i] === escapeChar) {
        i++;
        continue;
      }
      if (trimmed[i] === '"') {
        endIdx = i;
        break;
      }
    }
    const inner = endIdx >= 1 ? trimmed.slice(1, endIdx) : trimmed.slice(1);
    return style === 'powershell'
      ? unescapePowerShellDoubleQuoted(inner)
      : unescapeDoubleQuoted(inner);
  }

  if (trimmed.startsWith("'")) {
    if (style === 'shell') {
      // Handle POSIX concatenation like 'it'\''s ok'
      let result = '';
      let i = 0;
      while (i < trimmed.length) {
        if (trimmed[i] === "'") {
          const close = trimmed.indexOf("'", i + 1);
          if (close === -1) {
            result += trimmed.slice(i + 1);
            break;
          }
          result += trimmed.slice(i + 1, close);
          i = close + 1;
        } else if (trimmed.slice(i, i + 2) === "\\'") {
          result += "'";
          i += 2;
        } else if (trimmed[i] === '#') {
          break;
        } else if (/\s/.test(trimmed[i])) {
          break;
        } else {
          result += trimmed[i];
          i++;
        }
      }
      return result;
    }

    // YAML / TOML / PowerShell single-quote ('' escapes a literal ')
    let endIdx = -1;
    for (let i = 1; i < trimmed.length; i++) {
      if (trimmed[i] === "'") {
        if ((style === 'yaml' || style === 'powershell') && trimmed[i + 1] === "'") {
          i++;
          continue;
        }
        endIdx = i;
        break;
      }
    }
    const inner = endIdx >= 1 ? trimmed.slice(1, endIdx) : trimmed.slice(1);
    return style === 'yaml' || style === 'powershell'
      ? inner.replace(/''/g, "'")
      : inner;
  }

  return stripInlineComment(trimmed);
}

/**
 * Auto-detects the format of environment text using optional filename and content heuristics.
 */
export function detectEnvironmentFormat(content: string, filename?: string): EnvFormatId {
  const lowerFile = (filename || '').trim().toLowerCase();

  if (lowerFile) {
    if (lowerFile.endsWith('.devvault-env.json')) return 'devvault-json';
    if (lowerFile.endsWith('.json')) {
      try {
        const parsed = JSON.parse(content);
        if (
          parsed &&
          typeof parsed === 'object' &&
          (parsed.format === 'devvault-environment' ||
            parsed.format === 'devvault-environment-bundle' ||
            Array.isArray(parsed) ||
            Array.isArray(parsed.environments) ||
            (typeof parsed.name === 'string' && typeof parsed.variables === 'object'))
        ) {
          return 'devvault-json';
        }
      } catch {}
      return 'json';
    }
    if (lowerFile.endsWith('.yaml') || lowerFile.endsWith('.yml')) return 'yaml';
    if (lowerFile.endsWith('.toml')) return 'toml';
    if (lowerFile.endsWith('.sh') || lowerFile.endsWith('.bash') || lowerFile.endsWith('.zsh')) {
      return 'shell';
    }
    if (lowerFile.endsWith('.ps1')) return 'powershell';
    if (lowerFile === '.env' || lowerFile.endsWith('.env') || lowerFile.includes('.env.')) {
      return 'dotenv';
    }
  }

  const trimmed = content.trim();
  if (!trimmed) return 'dotenv';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (
        parsed &&
        typeof parsed === 'object' &&
        (parsed.format === 'devvault-environment' ||
          parsed.format === 'devvault-environment-bundle' ||
          Array.isArray(parsed) ||
          Array.isArray(parsed.environments) ||
          (typeof parsed.name === 'string' && typeof parsed.variables === 'object'))
      ) {
        return 'devvault-json';
      }
      return 'json';
    } catch {
      // fall through
    }
  }

  const nonCommentLines = trimmed
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (nonCommentLines.some((l) => /^\$env:[A-Za-z_][A-Za-z0-9_]*\s*=/.test(l))) {
    return 'powershell';
  }

  if (
    trimmed.startsWith('#!/') ||
    (nonCommentLines.length > 0 &&
      nonCommentLines.filter((l) => /^export\s+[A-Za-z_][A-Za-z0-9_-]*\s*=/.test(l)).length >=
        Math.ceil(nonCommentLines.length / 2))
  ) {
    return 'shell';
  }

  // TOML heuristics: [section] headers or `KEY = "value"` with spaces around `=` and quoted value
  const hasTomlSection = nonCommentLines.some((l) => /^\[[A-Za-z0-9_.-]+\]$/.test(l));
  const hasTomlAssignments = nonCommentLines.some((l) =>
    /^[A-Za-z0-9_-]+\s+=\s+(".*"|'.*'|\d+|true|false)$/.test(l)
  );
  if (hasTomlSection || (hasTomlAssignments && !nonCommentLines.some((l) => /^[A-Za-z0-9_-]+=/.test(l)))) {
    return 'toml';
  }

  // YAML heuristics: `key: value` without `=` before `:`
  const yamlLineCount = nonCommentLines.filter((l) =>
    /^(-\s+)?[A-Za-z0-9_.-]+:\s*.*$/.test(l) && !l.includes('://')
  ).length;
  const eqLineCount = nonCommentLines.filter((l) => /^(export\s+)?[A-Za-z0-9_.-]+\s*=/.test(l)).length;
  if (yamlLineCount > 0 && yamlLineCount >= eqLineCount) {
    return 'yaml';
  }

  return 'dotenv';
}

function parseDotenvOrShell(content: string, mode: 'dotenv' | 'shell'): {
  variables: Record<string, string>;
  warnings: string[];
} {
  const variables: Record<string, string> = {};
  const warnings: string[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    i++;

    if (!trimmed || trimmed.startsWith('#')) continue;

    let body = trimmed;
    if (/^export\s+/.test(body)) {
      body = body.replace(/^export\s+/, '').trim();
    }

    const eqIdx = body.indexOf('=');
    if (eqIdx <= 0) {
      warnings.push(`Skipped unrecognized line ${i}: "${trimmed.slice(0, 40)}"`);
      continue;
    }

    const key = body.slice(0, eqIdx).trim();
    if (!/^[A-Za-z0-9_.-]+$/.test(key)) {
      warnings.push(`Skipped invalid key "${key}" on line ${i}`);
      continue;
    }

    let rawVal = body.slice(eqIdx + 1).trim();

    // Support multiline double-quoted values in .env / shell
    if (rawVal.startsWith('"')) {
      const hasClosingQuote = (s: string): boolean => {
        let escaped = false;
        for (let idx = 1; idx < s.length; idx++) {
          if (escaped) {
            escaped = false;
            continue;
          }
          if (s[idx] === '\\') {
            escaped = true;
            continue;
          }
          if (s[idx] === '"') return true;
        }
        return false;
      };

      while (!hasClosingQuote(rawVal) && i < lines.length) {
        rawVal += '\n' + lines[i];
        i++;
      }
    } else if (rawVal.startsWith("'")) {
      const hasClosingSingleQuote = (s: string): boolean => {
        let idx = 0;
        let inSingle = false;
        while (idx < s.length) {
          if (inSingle) {
            if (s[idx] === "'") {
              inSingle = false;
            }
            idx++;
          } else {
            if (s[idx] === "'") {
              inSingle = true;
              idx++;
            } else if (s.slice(idx, idx + 2) === "\\'") {
              idx += 2;
            } else if (s[idx] === '#' || /\s/.test(s[idx])) {
              break;
            } else {
              idx++;
            }
          }
        }
        return !inSingle;
      };

      while (!hasClosingSingleQuote(rawVal) && i < lines.length) {
        rawVal += '\n' + lines[i];
        i++;
      }
    }

    variables[key] = parseQuotedOrUnquotedScalar(rawVal, mode);
  }

  return { variables, warnings };
}

function parsePowerShell(content: string): {
  variables: Record<string, string>;
  warnings: string[];
} {
  const variables: Record<string, string> = {};
  const warnings: string[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const match = trimmed.match(/^\$env:([A-Za-z0-9_.-]+)\s*=\s*(.*)$/i);
    if (!match) {
      warnings.push(`Skipped non-PowerShell env line ${idx + 1}`);
      return;
    }
    const key = match[1].trim();
    const rawVal = match[2].trim();
    variables[key] = parseQuotedOrUnquotedScalar(rawVal, 'powershell');
  });

  return { variables, warnings };
}

function parseToml(content: string): {
  variables: Record<string, string>;
  warnings: string[];
} {
  const topLevel: Record<string, string> = {};
  const envSectionVars: Record<string, string> = {};
  const warnings: string[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  let currentSection = '';
  let hasExplicitEnvSection = false;

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const secMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      currentSection = secMatch[1].trim().toLowerCase();
      if (currentSection === 'vars' || currentSection === 'env' || currentSection === 'environment' || currentSection === 'variables') {
        hasExplicitEnvSection = true;
      }
      return;
    }

    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) {
      warnings.push(`Skipped unrecognized TOML line ${idx + 1}`);
      return;
    }

    let key = trimmed.slice(0, eqIdx).trim();
    if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
      key = key.slice(1, -1);
    }
    const rawVal = trimmed.slice(eqIdx + 1).trim();
    const parsedVal = parseQuotedOrUnquotedScalar(rawVal, 'toml');

    if (!currentSection) {
      topLevel[key] = parsedVal;
    } else if (
      currentSection === 'vars' ||
      currentSection === 'env' ||
      currentSection === 'environment' ||
      currentSection === 'variables'
    ) {
      envSectionVars[key] = parsedVal;
    }
  });

  return {
    variables: hasExplicitEnvSection ? envSectionVars : topLevel,
    warnings,
  };
}

function parseYaml(content: string): {
  variables: Record<string, string>;
  warnings: string[];
} {
  const variables: Record<string, string> = {};
  const sectionVars: Record<string, string> = {};
  const warnings: string[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  const ENV_SECTIONS = new Set(['env', 'environment', 'variables', 'data', 'stringdata', 'vars']);
  let activeSection: string | null = null;
  let sectionIndent = -1;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed === '---' || trimmed === '...') {
      continue;
    }

    const indent = rawLine.length - rawLine.trimStart().length;

    if (activeSection !== null && indent <= sectionIndent && !trimmed.startsWith('-')) {
      activeSection = null;
      sectionIndent = -1;
    }

    // Docker Compose list item under environment: `- KEY=VALUE`
    if (trimmed.startsWith('-')) {
      const itemBody = trimmed.slice(1).trim();
      const eqIdx = itemBody.indexOf('=');
      if (eqIdx > 0) {
        const k = itemBody.slice(0, eqIdx).trim();
        const v = parseQuotedOrUnquotedScalar(itemBody.slice(eqIdx + 1), 'dotenv');
        if (activeSection) {
          sectionVars[k] = v;
        } else {
          variables[k] = v;
        }
      }
      continue;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) {
      warnings.push(`Skipped unrecognized YAML line ${i + 1}`);
      continue;
    }

    let key = trimmed.slice(0, colonIdx).trim();
    if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
      key = key.slice(1, -1);
    }

    const rest = trimmed.slice(colonIdx + 1).trim();
    if (!rest || rest.startsWith('#')) {
      // Nested section header
      if (ENV_SECTIONS.has(key.toLowerCase())) {
        activeSection = key.toLowerCase();
        sectionIndent = indent;
      } else if (activeSection === null) {
        // Empty scalar value at top level (e.g., `KEY:`)
        variables[key] = '';
      }
      continue;
    }

    const val = parseQuotedOrUnquotedScalar(rest, 'yaml');
    if (activeSection !== null && indent > sectionIndent) {
      sectionVars[key] = val;
    } else if (indent === 0) {
      variables[key] = val;
    }
  }

  const finalVars = Object.keys(sectionVars).length > 0 ? sectionVars : variables;
  return { variables: finalVars, warnings };
}

function normalizeJsonVariables(rawObj: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawObj)) {
    const trimmedKey = k.trim();
    if (!trimmedKey || v === undefined) continue;
    if (v === null) {
      out[trimmedKey] = '';
    } else if (typeof v === 'object') {
      out[trimmedKey] = JSON.stringify(v);
    } else {
      out[trimmedKey] = String(v);
    }
  }
  return out;
}

function parseJsonOrDevVault(content: string): {
  detectedFormat: 'json' | 'devvault-json';
  environments: ParsedEnvironmentProfile[];
  warnings: string[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(content);
    const warnings: string[] = [];

    if (Array.isArray(parsed)) {
      const profiles: ParsedEnvironmentProfile[] = [];
      for (const item of parsed) {
        if (item && typeof item === 'object' && typeof (item as any).variables === 'object') {
          const obj = item as any;
          profiles.push({
            name: typeof obj.name === 'string' ? obj.name : undefined,
            color: typeof obj.color === 'string' ? obj.color : undefined,
            description: typeof obj.description === 'string' ? obj.description : undefined,
            variables: normalizeJsonVariables(obj.variables),
          });
        }
      }
      if (profiles.length === 0) {
        return {
          detectedFormat: 'devvault-json',
          environments: [],
          warnings,
          error: 'JSON array did not contain valid DevVault environment objects.',
        };
      }
      return { detectedFormat: 'devvault-json', environments: profiles, warnings };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        detectedFormat: 'json',
        environments: [],
        warnings,
        error: 'JSON content must be an object or array of environment profiles.',
      };
    }

    const obj = parsed as Record<string, unknown>;

    // Bundle format: { format: 'devvault-environment-bundle', environments: [...] }
    if (Array.isArray(obj.environments)) {
      const profiles: ParsedEnvironmentProfile[] = [];
      for (const item of obj.environments) {
        if (item && typeof item === 'object' && typeof (item as any).variables === 'object') {
          const envItem = item as any;
          profiles.push({
            name: typeof envItem.name === 'string' ? envItem.name : undefined,
            color: typeof envItem.color === 'string' ? envItem.color : undefined,
            description: typeof envItem.description === 'string' ? envItem.description : undefined,
            variables: normalizeJsonVariables(envItem.variables),
          });
        }
      }
      if (profiles.length > 0) {
        return { detectedFormat: 'devvault-json', environments: profiles, warnings };
      }
    }

    // Single DevVault profile: { name, variables: {...} }
    if (
      typeof obj.variables === 'object' &&
      obj.variables !== null &&
      !Array.isArray(obj.variables)
    ) {
      return {
        detectedFormat: 'devvault-json',
        environments: [
          {
            name: typeof obj.name === 'string' ? obj.name : undefined,
            color: typeof obj.color === 'string' ? obj.color : undefined,
            description: typeof obj.description === 'string' ? obj.description : undefined,
            variables: normalizeJsonVariables(obj.variables as Record<string, unknown>),
          },
        ],
        warnings,
      };
    }

    // Nested { env: {...} }
    if (
      Object.keys(obj).length === 1 &&
      typeof obj.env === 'object' &&
      obj.env !== null &&
      !Array.isArray(obj.env)
    ) {
      return {
        detectedFormat: 'json',
        environments: [{ variables: normalizeJsonVariables(obj.env as Record<string, unknown>) }],
        warnings,
      };
    }

    // Flat key-value JSON
    return {
      detectedFormat: 'json',
      environments: [{ variables: normalizeJsonVariables(obj) }],
      warnings,
    };
  } catch (err: any) {
    return {
      detectedFormat: 'json',
      environments: [],
      warnings: [],
      error: err?.message || 'Invalid JSON syntax',
    };
  }
}

/**
 * Parses environment variables from any supported format (or auto-detects).
 */
export function parseEnvironmentContent(
  content: string,
  format: EnvFormatId | 'auto' = 'auto',
  options?: { filename?: string }
): ParsedEnvironmentResult {
  if (!content || !content.trim()) {
    return {
      success: false,
      detectedFormat: format === 'auto' ? 'dotenv' : format,
      environments: [],
      variables: {},
      warnings: [],
      error: 'Input content is empty.',
    };
  }

  const detectedFormat =
    format === 'auto' ? detectEnvironmentFormat(content, options?.filename) : format;

  if (detectedFormat === 'json' || detectedFormat === 'devvault-json') {
    const jsonRes = parseJsonOrDevVault(content);
    if (jsonRes.error || jsonRes.environments.length === 0) {
      return {
        success: false,
        detectedFormat: jsonRes.detectedFormat,
        environments: [],
        variables: {},
        warnings: jsonRes.warnings,
        error: jsonRes.error || 'No environment variables found in JSON.',
      };
    }
    const mergedVars: Record<string, string> = {};
    for (const env of jsonRes.environments) {
      Object.assign(mergedVars, env.variables);
    }
    return {
      success: true,
      detectedFormat: jsonRes.detectedFormat,
      environments: jsonRes.environments,
      variables: mergedVars,
      warnings: jsonRes.warnings,
    };
  }

  let parsed: { variables: Record<string, string>; warnings: string[] };
  switch (detectedFormat) {
    case 'dotenv':
      parsed = parseDotenvOrShell(content, 'dotenv');
      break;
    case 'shell':
      parsed = parseDotenvOrShell(content, 'shell');
      break;
    case 'powershell':
      parsed = parsePowerShell(content);
      break;
    case 'toml':
      parsed = parseToml(content);
      break;
    case 'yaml':
      parsed = parseYaml(content);
      break;
  }

  const varCount = Object.keys(parsed.variables).length;
  if (varCount === 0) {
    return {
      success: false,
      detectedFormat,
      environments: [],
      variables: {},
      warnings: parsed.warnings,
      error: `No valid variables found when parsing as ${ENV_FORMAT_SPECS[detectedFormat].label}.`,
    };
  }

  return {
    success: true,
    detectedFormat,
    environments: [{ variables: parsed.variables }],
    variables: parsed.variables,
    warnings: parsed.warnings,
  };
}

/**
 * Converts environment text from one format (or auto-detected) into any target format.
 */
export function convertEnvironmentFormat(
  content: string,
  targetFormat: EnvFormatId,
  sourceFormat: EnvFormatId | 'auto' = 'auto',
  options: EnvExportOptions & { filename?: string } = {}
): ConvertEnvironmentResult {
  const parsed = parseEnvironmentContent(content, sourceFormat, {
    filename: options.filename,
  });

  if (!parsed.success) {
    return {
      success: false,
      sourceFormat: parsed.detectedFormat,
      targetFormat,
      output: '',
      variableCount: 0,
      warnings: parsed.warnings,
      error: parsed.error || 'Failed to parse source environment content.',
    };
  }

  const firstProfile = parsed.environments[0];
  const output = formatVariables(parsed.variables, targetFormat, {
    ...options,
    name: options.name ?? firstProfile?.name,
    color: options.color ?? firstProfile?.color,
    description: options.description ?? firstProfile?.description,
  });

  return {
    success: true,
    sourceFormat: parsed.detectedFormat,
    targetFormat,
    output,
    variableCount: Object.keys(parsed.variables).length,
    warnings: parsed.warnings,
  };
}
