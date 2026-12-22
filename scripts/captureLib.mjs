import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkDuplicateSnippet } from '../server/apiServer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_REPO_DATA_FILE = path.join(REPO_ROOT, 'devvault-data.json');
export const DEFAULT_REPO_SERVER_CONFIG = path.join(REPO_ROOT, 'server-config.json');

const MAX_CAPTURED_OUTPUT_CHARS = 32000;

/**
 * Strips ANSI escape sequences and normalizes carriage returns for clean terminal card output.
 */
export function stripAnsi(input) {
  if (!input) return '';
  const withoutAnsi = String(input)
    // OSC sequences (hyperlinks, window titles, shell integration markers)
    .replace(/\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)/g, '')
    // CSI sequences
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    // Single-character ESC sequences
    .replace(/\x1B[@-Z\\-_]/g, '');

  return withoutAnsi
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      if (!line.includes('\r')) return line;
      const segments = line.split('\r');
      return segments[segments.length - 1];
    })
    .join('\n')
    .replace(/\n+$/, '');
}

/**
 * Formats millisecond durations into DevVault's human-readable executionDuration format.
 */
export function formatDuration(ms) {
  const numeric = Number(ms);
  if (!Number.isFinite(numeric) || numeric < 0) return '0ms';
  if (numeric < 1000) return `${Math.max(1, Math.round(numeric))}ms`;
  return `${(numeric / 1000).toFixed(2)}s`;
}

/**
 * Abbreviates paths inside home directory with ~ for prompt display.
 */
export function formatPromptCwd(cwd, homeDir = os.homedir()) {
  if (!cwd) return '~';
  if (homeDir && cwd === homeDir) return '~';
  if (homeDir && cwd.startsWith(homeDir + path.sep)) {
    return `~/${cwd.slice(homeDir.length + 1).replace(/\\/g, '/')}`;
  }
  return cwd;
}

/**
 * Builds terminal environment metadata for DevVault Terminal Emulator & Social Cards.
 */
export function buildTerminalMetadata({
  user,
  host,
  cwd,
  homeDir = os.homedir(),
  durationMs,
} = {}) {
  let resolvedUser = user;
  if (!resolvedUser) {
    try {
      resolvedUser = os.userInfo().username || 'dev';
    } catch {
      resolvedUser = process.env.USER || process.env.USERNAME || 'dev';
    }
  }
  const resolvedHost = host || os.hostname() || 'localhost';
  const resolvedCwd = formatPromptCwd(cwd || process.cwd(), homeDir);
  const symbol = resolvedUser === 'root' ? '#' : '$';
  return {
    simulatedUser: resolvedUser,
    simulatedHost: resolvedHost,
    simulatedCwd: resolvedCwd,
    simulatedPrompt: `${resolvedUser}@${resolvedHost}:${resolvedCwd} ${symbol}`,
    ...(durationMs !== undefined ? { executionDuration: formatDuration(durationMs) } : {}),
  };
}

/**
 * Returns true if the command is invoking DevVault's own CLI capture entrypoint.
 */
export function isCaptureSelfCommand(command) {
  if (!command || typeof command !== 'string') return true;
  const trimmed = command.trim();
  if (!trimmed) return true;

  const selfPatterns = [
    /^(?:sudo\s+)?(?:devvault|dv)(?:\s+(?:capture|save|add|last|init|shell-init|help|--help|-h|--version|-v))?(?:\s|$)/i,
    /^(?:sudo\s+)?dv-capture(?:\s|$)/i,
    /^npm\s+run\s+(?:capture|cli)(?:\s|$)/i,
    /^npx\s+(?:-y\s+)?devvault(?:\s|$)/i,
    /^node\s+(?:\.\/)?(?:bin\/devvault\.mjs|scripts\/captureCommand\.mjs)(?:\s|$)/i,
  ];

  return selfPatterns.some((re) => re.test(trimmed));
}

/**
 * Unwraps `devvault run -- <cmd>` or `dvr <cmd>` into the inner command if encountered in history.
 */
export function unwrapRunnerCommand(command) {
  if (!command || typeof command !== 'string') return '';
  const trimmed = command.trim();
  const runMatch = trimmed.match(/^(?:devvault|dv)\s+(?:run|exec)\s+(?:--\s+)?([\s\S]+)$/i);
  if (runMatch) return runMatch[1].trim();
  const dvrMatch = trimmed.match(/^dvr\s+([\s\S]+)$/i);
  if (dvrMatch) return dvrMatch[1].trim();
  return trimmed;
}

export function parseBashHistory(content) {
  if (!content) return [];
  const entries = [];
  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    // Skip bash HISTTIMEFORMAT timestamp lines (#1700000000)
    if (/^#\d+$/.test(line.trim())) continue;
    entries.push(line.trim());
  }
  return entries;
}

export function parseZshHistory(content) {
  if (!content) return [];
  const entries = [];
  let buffer = '';
  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    let line = rawLine;
    if (!buffer) {
      const extMatch = line.match(/^:\s*\d+:\d+;(.*)$/);
      if (extMatch) {
        line = extMatch[1];
      }
    }
    if (line.endsWith('\\')) {
      buffer += line.slice(0, -1) + '\n';
      continue;
    }
    const combined = (buffer + line).trim();
    buffer = '';
    if (combined) entries.push(combined);
  }
  if (buffer.trim()) entries.push(buffer.trim());
  return entries;
}

export function parseFishHistory(content) {
  if (!content) return [];
  const entries = [];
  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    const match = rawLine.match(/^\s*-\s*cmd:\s*(.+)$/);
    if (match) {
      const cmd = match[1].replace(/\\n/g, '\n').trim();
      if (cmd) entries.push(cmd);
    }
  }
  return entries;
}

export function parsePowerShellHistory(content) {
  if (!content) return [];
  const entries = [];
  let buffer = '';
  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trimEnd();
    if (line.endsWith('`')) {
      buffer += line.slice(0, -1) + '\n';
      continue;
    }
    const combined = (buffer + line).trim();
    buffer = '';
    if (combined) entries.push(combined);
  }
  if (buffer.trim()) entries.push(buffer.trim());
  return entries;
}

export function parseHistoryByPath(filePath, content) {
  const lower = path.basename(filePath).toLowerCase();
  if (lower.includes('zsh')) return parseZshHistory(content);
  if (lower.includes('fish')) return parseFishHistory(content);
  if (lower.includes('consolehost') || lower.endsWith('.txt')) return parsePowerShellHistory(content);
  return parseBashHistory(content);
}

/**
 * Picks the last non-DevVault command from a parsed history array.
 */
export function findLastUserCommand(entries) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const candidate = unwrapRunnerCommand(entries[i]);
    if (candidate && !isCaptureSelfCommand(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function getDevVaultStateDir({ env = process.env, homeDir = os.homedir() } = {}) {
  return env.DEVVAULT_STATE_DIR || path.join(homeDir, '.devvault');
}

export function getLastRunFilePath(options = {}) {
  return path.join(getDevVaultStateDir(options), 'last-run.json');
}

export function getLastCommandFilePath(options = {}) {
  return path.join(getDevVaultStateDir(options), 'last-command.json');
}

export function saveLastRunRecord(record, options = {}) {
  const fsImpl = options.fsImpl || fs;
  const filePath = getLastRunFilePath(options);
  const dir = path.dirname(filePath);
  if (!fsImpl.existsSync(dir)) {
    fsImpl.mkdirSync(dir, { recursive: true });
  }
  fsImpl.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf8');
  return filePath;
}

export function readJsonSafe(filePath, fsImpl = fs) {
  try {
    if (!fsImpl.existsSync(filePath)) return null;
    return JSON.parse(fsImpl.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Resolves candidate shell history file paths ordered by relevance.
 */
export function getHistoryCandidatePaths({ env = process.env, homeDir = os.homedir(), platform = process.platform } = {}) {
  const candidates = [];
  if (env.HISTFILE) candidates.push(env.HISTFILE);

  const shellName = path.basename(env.SHELL || '').toLowerCase();
  if (shellName.includes('zsh')) {
    candidates.push(path.join(homeDir, '.zsh_history'));
    candidates.push(path.join(homeDir, '.zhistory'));
  } else if (shellName.includes('fish')) {
    candidates.push(path.join(env.XDG_DATA_HOME || path.join(homeDir, '.local', 'share'), 'fish', 'fish_history'));
  }

  candidates.push(path.join(homeDir, '.bash_history'));
  candidates.push(path.join(homeDir, '.zsh_history'));
  candidates.push(path.join(env.XDG_DATA_HOME || path.join(homeDir, '.local', 'share'), 'fish', 'fish_history'));

  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    candidates.push(
      path.join(appData, 'Microsoft', 'Windows', 'PowerShell', 'PSReadLine', 'ConsoleHost_history.txt')
    );
  } else {
    candidates.push(
      path.join(
        env.XDG_DATA_HOME || path.join(homeDir, '.local', 'share'),
        'powershell',
        'PSReadLine',
        'ConsoleHost_history.txt'
      )
    );
  }

  return Array.from(new Set(candidates.filter(Boolean)));
}

/**
 * Detects the previously executed command and any pre-captured output/timing metadata.
 */
export function detectPreviousCommand(options = {}) {
  const env = options.env || process.env;
  const homeDir = options.homeDir || os.homedir();
  const platform = options.platform || process.platform;
  const fsImpl = options.fsImpl || fs;

  const lastRun = readJsonSafe(getLastRunFilePath({ env, homeDir }), fsImpl);
  const lastHook = readJsonSafe(getLastCommandFilePath({ env, homeDir }), fsImpl);

  // Pick the most recent valid state record (last-run vs shell hook)
  const validLastRun =
    lastRun && lastRun.command && !isCaptureSelfCommand(lastRun.command) ? lastRun : null;
  const validLastHook =
    lastHook && lastHook.command && !isCaptureSelfCommand(unwrapRunnerCommand(lastHook.command))
      ? { ...lastHook, command: unwrapRunnerCommand(lastHook.command) }
      : null;

  let bestState = null;
  if (validLastRun && validLastHook) {
    bestState =
      Number(validLastRun.timestamp || 0) >= Number(validLastHook.timestamp || 0)
        ? { source: 'last-run', ...validLastRun }
        : { source: 'shell-hook', ...validLastHook };
  } else if (validLastRun) {
    bestState = { source: 'last-run', ...validLastRun };
  } else if (validLastHook) {
    bestState = { source: 'shell-hook', ...validLastHook };
  }

  // Check shell history files and compare mtime against state record timestamp
  const candidates = getHistoryCandidatePaths({ env, homeDir, platform });
  let freshestHistory = null;

  for (const histPath of candidates) {
    try {
      if (!fsImpl.existsSync(histPath)) continue;
      const stat = fsImpl.statSync(histPath);
      if (!stat || !stat.isFile || !stat.isFile()) continue;
      const raw = fsImpl.readFileSync(histPath, 'utf8');
      const entries = parseHistoryByPath(histPath, raw);
      const command = findLastUserCommand(entries);
      if (!command) continue;

      if (!freshestHistory || stat.mtimeMs > freshestHistory.mtimeMs) {
        freshestHistory = {
          source: 'history',
          historyFile: histPath,
          mtimeMs: stat.mtimeMs,
          command,
        };
      }
    } catch {
      // Ignore unreadable history files
    }
  }

  if (bestState && freshestHistory) {
    const stateTs = Number(bestState.timestamp || 0);
    // If history file was updated strictly after the state file (with 1.5s tolerance) and has a different command,
    // prefer the newer history command so stale last-run records don't shadow newer shell commands.
    if (freshestHistory.mtimeMs > stateTs + 1500 && freshestHistory.command !== bestState.command) {
      return freshestHistory;
    }
    return bestState;
  }

  if (bestState) return bestState;
  if (freshestHistory) return freshestHistory;

  if (env.DEVVAULT_LAST_CMD && !isCaptureSelfCommand(env.DEVVAULT_LAST_CMD)) {
    return {
      source: 'env',
      command: unwrapRunnerCommand(env.DEVVAULT_LAST_CMD),
    };
  }

  return null;
}

/**
 * Checks whether a terminal line looks like a shell prompt or self-capture invocation.
 */
function looksLikePromptOrCaptureLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/(?:^|\s)(?:devvault|dv)\s*(?:capture|save|add|last)?(?:\s|$)/.test(trimmed) && /[$#%❯>]\s/.test(trimmed)) {
    return true;
  }
  if (/^(?:npm\s+run\s+capture|node\s+bin\/devvault\.mjs)/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Extracts the previous command's output from captured terminal scrollback lines (e.g., tmux capture-pane).
 */
export function extractOutputFromTmuxLines(lines, previousCommand) {
  if (!Array.isArray(lines) || lines.length === 0 || !previousCommand) return '';
  const targetCmd = previousCommand.split('\n')[0].trim();
  if (!targetCmd) return '';

  // Find last line matching the command (skipping trailing self-capture invocations)
  let cmdLineIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    const trimmed = line.trim();
    if (isCaptureSelfCommand(trimmed) || looksLikePromptOrCaptureLine(trimmed)) {
      continue;
    }
    if (trimmed === targetCmd || trimmed.endsWith(` ${targetCmd}`) || trimmed.includes(targetCmd)) {
      // Avoid matching lines that are clearly an echo inside devvault output itself
      if (trimmed.startsWith('Detected command:')) continue;
      cmdLineIdx = i;
      break;
    }
  }

  if (cmdLineIdx === -1) return '';

  // Collect lines after cmdLineIdx until the next prompt / capture invocation
  const outputLines = [];
  for (let i = cmdLineIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (looksLikePromptOrCaptureLine(trimmed)) {
      break;
    }
    if (/^[\w.-]+@[\w.-]+[:\s].*[$#%❯>]\s*$/.test(trimmed)) {
      break;
    }
    if (
      /^[\w.-]+@[\w.-]+[:\s].*[$#%❯>]\s+(?:devvault|dv|npm\s+run\s+capture|node\s+bin\/devvault\.mjs)/.test(
        trimmed
      )
    ) {
      break;
    }
    // Starship / single-symbol prompt followed by capture command
    if (/^[$#%❯>]\s*(?:devvault|dv|npm\s+run\s+capture)/.test(trimmed)) {
      break;
    }
    outputLines.push(line);
  }

  // Trim leading/trailing blank lines
  while (outputLines.length > 0 && !outputLines[0].trim()) outputLines.shift();
  while (outputLines.length > 0 && !outputLines[outputLines.length - 1].trim()) outputLines.pop();

  // If the last line is a bare shell prompt (e.g. "user@host:~$ "), drop it
  if (outputLines.length > 0) {
    const last = outputLines[outputLines.length - 1].trim();
    if (/^(?:[\w.-]+@[\w.-]+.*)?[$#%❯>]$/.test(last)) {
      outputLines.pop();
    }
  }

  const joined = stripAnsi(outputLines.join('\n')).trim();
  return joined.slice(0, MAX_CAPTURED_OUTPUT_CHARS);
}

/**
 * Attempts to read the previous command's output from the current tmux pane if running inside tmux.
 */
export function captureTmuxOutput(previousCommand, env = process.env) {
  if (!env.TMUX || !previousCommand) return '';
  try {
    const raw = execFileSync('tmux', ['capture-pane', '-p', '-S', '-500'], {
      encoding: 'utf8',
      timeout: 1500,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return extractOutputFromTmuxLines(raw.split('\n'), previousCommand);
  } catch {
    return '';
  }
}

/**
 * Infers sensible DevVault metadata (category, type, tags, language) from a CLI command.
 */
export function inferCommandMetadata(command, { shell = process.env.SHELL || '' } = {}) {
  const cmd = String(command || '').trim();
  const lower = cmd.toLowerCase();
  const firstToken = lower.replace(/^(?:sudo|env|time|nice)\s+/, '').split(/[\s|;&]+/)[0] || '';
  const binary = path.basename(firstToken);

  const categoryRules = [
    { match: ['git', 'gh'], category: 'Git', tags: ['git'] },
    { match: ['docker', 'docker-compose', 'podman', 'buildah'], category: 'Docker', tags: ['docker'] },
    { match: ['kubectl', 'helm', 'k9s', 'minikube', 'kind', 'oc'], category: 'Kubernetes', tags: ['k8s', 'kubernetes'] },
    { match: ['npm', 'npx', 'yarn', 'pnpm', 'node', 'bun', 'deno', 'expo'], category: 'Node.js', tags: ['node'] },
    { match: ['python', 'python3', 'pip', 'pip3', 'uv', 'pytest', 'poetry'], category: 'Python', tags: ['python'] },
    { match: ['curl', 'wget', 'http', 'ssh', 'scp', 'rsync', 'dig', 'nslookup', 'ping', 'netstat', 'ss', 'lsof', 'nc', 'nmap'], category: 'Curl & Network', tags: ['network'] },
    { match: ['psql', 'pg_dump', 'pg_restore', 'mysql', 'mysqldump', 'sqlite3', 'mongosh', 'redis-cli'], category: 'Database', tags: ['database'] },
    { match: ['ffmpeg', 'ffprobe', 'convert', 'magick'], category: 'Media', tags: ['media'] },
    { match: ['systemctl', 'journalctl', 'service', 'ps', 'kill', 'killall', 'top', 'htop', 'df', 'du', 'free', 'uname', 'chmod', 'chown', 'tar', 'grep', 'rg', 'find', 'sed', 'awk', 'jq'], category: 'System', tags: ['linux', 'cli'] },
    { match: ['terraform', 'tofu', 'ansible', 'aws', 'gcloud', 'az', 'firebase'], category: 'Cloud & Infra', tags: ['cloud'] },
  ];

  let category = 'CLI';
  const tags = new Set();

  for (const rule of categoryRules) {
    if (rule.match.includes(binary)) {
      category = rule.category;
      for (const t of rule.tags) tags.add(t);
      break;
    }
  }

  if (binary) {
    tags.add(binary.replace(/[^a-z0-9_-]/g, ''));
  }

  // Add second subcommand token if clean (e.g. `git status` -> `status`)
  const tokens = lower
    .replace(/^(?:sudo|env|time|nice)\s+/, '')
    .split(/\s+/)
    .filter((t) => t && !t.startsWith('-') && !t.includes('=') && !t.includes('/'));
  if (tokens.length > 1) {
    const sub = tokens[1].replace(/[^a-z0-9_-]/g, '');
    if (sub && sub.length >= 2 && sub.length <= 20) {
      tags.add(sub);
    }
  }

  const isMultiStep = cmd.includes('\n') || /\s&&\s|\s;\s/.test(cmd);
  const type = isMultiStep ? 'recipe' : 'command';
  if (type === 'recipe') tags.add('recipe');

  const shellBase = path.basename(shell).toLowerCase();
  let language = 'bash';
  if (shellBase.includes('zsh')) language = 'zsh';
  else if (shellBase.includes('pwsh') || shellBase.includes('powershell')) language = 'powershell';

  return {
    type,
    category,
    language,
    tags: Array.from(tags).filter(Boolean).slice(0, 5),
  };
}

/**
 * Runs a command via the user's shell, streaming live output while capturing stdout/stderr and timing.
 */
export function runAndCaptureCommand(command, options = {}) {
  const {
    cwd = process.cwd(),
    env = process.env,
    shell = env.SHELL || (process.platform === 'win32' ? 'powershell.exe' : '/bin/bash'),
    streamOutput = true,
    saveState = true,
    stateDir,
    homeDir = os.homedir(),
  } = options;

  return new Promise((resolve, reject) => {
    const startMs = Date.now();
    let combined = '';

    const shellArgs =
      process.platform === 'win32'
        ? shell.toLowerCase().includes('cmd')
          ? ['/c', command]
          : ['-NoProfile', '-Command', command]
        : ['-c', command];

    const child = spawn(shell, shellArgs, {
      cwd,
      env,
      stdio: ['inherit', 'pipe', 'pipe'],
    });

    const appendChunk = (chunk, targetStream) => {
      const text = chunk.toString('utf8');
      if (streamOutput && targetStream) {
        targetStream.write(text);
      }
      if (combined.length < MAX_CAPTURED_OUTPUT_CHARS) {
        combined += text;
      }
    };

    child.stdout?.on('data', (chunk) => appendChunk(chunk, process.stdout));
    child.stderr?.on('data', (chunk) => appendChunk(chunk, process.stderr));

    child.on('error', (err) => {
      reject(err);
    });

    child.on('close', (code) => {
      const durationMs = Date.now() - startMs;
      const cleanOutput = stripAnsi(combined).slice(0, MAX_CAPTURED_OUTPUT_CHARS);
      const terminalMeta = buildTerminalMetadata({ cwd, homeDir, durationMs });
      const record = {
        command,
        output: cleanOutput,
        exitCode: typeof code === 'number' ? code : 0,
        durationMs,
        timestamp: Date.now(),
        ...terminalMeta,
      };

      if (saveState) {
        try {
          saveLastRunRecord(record, {
            env: stateDir ? { ...env, DEVVAULT_STATE_DIR: stateDir } : env,
            homeDir,
          });
        } catch {
          // Non-fatal if state dir is not writable
        }
      }

      resolve(record);
    });
  });
}

/**
 * Attempts to read text from the OS clipboard using common CLI clipboard utilities.
 */
export function readSystemClipboard() {
  const candidates =
    process.platform === 'darwin'
      ? [['pbpaste', []]]
      : process.platform === 'win32'
        ? [['powershell.exe', ['-NoProfile', '-Command', 'Get-Clipboard']]]
        : [
            ['wl-paste', ['--no-newline']],
            ['xclip', ['-o', '-selection', 'clipboard']],
            ['xsel', ['--clipboard', '--output']],
          ];

  for (const [bin, args] of candidates) {
    try {
      const out = execFileSync(bin, args, {
        encoding: 'utf8',
        timeout: 1500,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      if (out && out.trim().length > 0) {
        return stripAnsi(out).slice(0, MAX_CAPTURED_OUTPUT_CHARS);
      }
    } catch {
      // Try next clipboard utility
    }
  }
  return '';
}

/**
 * Resolves Electron userData directory across Linux, macOS, and Windows.
 */
export function getElectronUserDataDir({
  env = process.env,
  homeDir = os.homedir(),
  platform = process.platform,
} = {}) {
  if (platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', 'DevVault');
  }
  if (platform === 'win32') {
    return path.join(env.APPDATA || path.join(homeDir, 'AppData', 'Roaming'), 'DevVault');
  }
  return path.join(env.XDG_CONFIG_HOME || path.join(homeDir, '.config'), 'DevVault');
}

/**
 * Resolves server connection config and candidate DevVault data file paths.
 */
export function resolveVaultTargets(options = {}) {
  const env = options.env || process.env;
  const homeDir = options.homeDir || os.homedir();
  const platform = options.platform || process.platform;
  const cwd = options.cwd || process.cwd();
  const fsImpl = options.fsImpl || fs;

  const userDataDir = getElectronUserDataDir({ env, homeDir, platform });
  const userDataFile = path.join(userDataDir, 'devvault-data.json');
  const userConfigFile = path.join(userDataDir, 'server-config.json');

  // Determine preferred local devvault-data.json matching electron/main.mjs
  let dataFile = options.dataFile || env.DEVVAULT_DATA_FILE || '';
  if (!dataFile) {
    const insideRepo =
      path.resolve(cwd) === REPO_ROOT || path.resolve(cwd).startsWith(REPO_ROOT + path.sep);
    if (insideRepo && fsImpl.existsSync(DEFAULT_REPO_DATA_FILE)) {
      dataFile = DEFAULT_REPO_DATA_FILE;
    } else if (fsImpl.existsSync(userDataFile)) {
      dataFile = userDataFile;
    } else if (fsImpl.existsSync(DEFAULT_REPO_DATA_FILE)) {
      dataFile = DEFAULT_REPO_DATA_FILE;
    } else {
      dataFile = userDataFile;
    }
  }

  // Load server configs to auto-discover port & API key
  const repoCfg = readJsonSafe(DEFAULT_REPO_SERVER_CONFIG, fsImpl);
  const userCfg = readJsonSafe(userConfigFile, fsImpl);
  const activeCfg = userCfg || repoCfg || {};

  const port = options.port || activeCfg.port || 4141;
  const serverUrl = (
    options.serverUrl ||
    env.DEVVAULT_API_URL ||
    `http://localhost:${port}`
  ).replace(/\/+$/, '');
  const apiKey = options.token ?? env.DEVVAULT_API_KEY ?? activeCfg.apiKey ?? '';

  return {
    dataFile,
    serverUrl,
    apiKey,
  };
}

/**
 * Saves a captured snippet/command to the running DevVault API server if reachable & writable,
 * or directly into DevVault's devvault-data.json file as a fallback.
 */
export async function saveCapturedCommandToDevVault(snippet, options = {}) {
  const fsImpl = options.fsImpl || fs;
  const fetchImpl = options.fetchImpl || fetch;
  const targets = resolveVaultTargets(options);

  // 1. Try running DevVault API server first unless --data-file was explicitly forced
  if (!options.dataFile && !options.env?.DEVVAULT_DATA_FILE) {
    try {
      const healthRes = await fetchImpl(`${targets.serverUrl}/api/health`, {
        method: 'GET',
        signal: AbortSignal.timeout ? AbortSignal.timeout(1200) : undefined,
      });

      if (healthRes.ok) {
        const endpoint =
          snippet.type === 'recipe'
            ? '/api/recipes'
            : snippet.type === 'snippet'
              ? '/api/snippets'
              : '/api/commands';

        // Check existing entries on server for deduplication if not skipped
        if (!options.allowDuplicate) {
          const checkHeaders = { Accept: 'application/json' };
          if (targets.apiKey) checkHeaders['Authorization'] = `Bearer ${targets.apiKey}`;
          const listRes = await fetchImpl(`${targets.serverUrl}/api/snippets`, {
            headers: checkHeaders,
            signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined,
          });
          if (listRes.ok) {
            const listJson = await listRes.json();
            const existing = Array.isArray(listJson?.snippets) ? listJson.snippets : [];
            const dup = checkDuplicateSnippet(snippet, existing);
            if (dup.isDuplicate) {
              return {
                saved: false,
                duplicate: true,
                reason: dup.reason,
                matchedTitle: dup.matched,
                destination: 'api',
                serverUrl: targets.serverUrl,
              };
            }
          }
        }

        const headers = { 'Content-Type': 'application/json' };
        if (targets.apiKey) headers['Authorization'] = `Bearer ${targets.apiKey}`;

        const postRes = await fetchImpl(`${targets.serverUrl}${endpoint}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(snippet),
          signal: AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined,
        });

        if (postRes.ok) {
          const data = await postRes.json();
          const savedItem = data.command || data.recipe || data.snippet || snippet;
          return {
            saved: true,
            duplicate: false,
            destination: 'api',
            serverUrl: targets.serverUrl,
            snippet: savedItem,
          };
        }
        // If 403 (e.g. allowWrite is disabled on embedded server), fall through cleanly to dataFile!
      }
    } catch {
      // Server not running; fall through cleanly to dataFile
    }
  }

  // 2. Direct persistence to DevVault data file
  let existing = [];
  if (fsImpl.existsSync(targets.dataFile)) {
    try {
      const parsed = JSON.parse(fsImpl.readFileSync(targets.dataFile, 'utf8'));
      if (Array.isArray(parsed)) existing = parsed;
    } catch {
      existing = [];
    }
  }

  if (!options.allowDuplicate) {
    const dup = checkDuplicateSnippet(snippet, existing);
    if (dup.isDuplicate) {
      return {
        saved: false,
        duplicate: true,
        reason: dup.reason,
        matchedTitle: dup.matched,
        destination: 'file',
        dataFile: targets.dataFile,
      };
    }
  }

  const now = Date.now();
  const itemToSave = {
    id: snippet.id || `cli-${now}-${Math.random().toString(36).substring(2, 7)}`,
    title: String(snippet.title),
    content: String(snippet.content),
    type: snippet.type || 'command',
    language: snippet.language || 'bash',
    description: snippet.description || '',
    tags: Array.isArray(snippet.tags) ? snippet.tags : [],
    category: snippet.category || 'CLI',
    platform: snippet.platform || 'all',
    starred: Boolean(snippet.starred),
    isPrivate: Boolean(snippet.isPrivate),
    ...(snippet.expectedOutput ? { expectedOutput: String(snippet.expectedOutput) } : {}),
    ...(snippet.executionDuration ? { executionDuration: String(snippet.executionDuration) } : {}),
    ...(snippet.simulatedPrompt ? { simulatedPrompt: String(snippet.simulatedPrompt) } : {}),
    ...(snippet.simulatedUser ? { simulatedUser: String(snippet.simulatedUser) } : {}),
    ...(snippet.simulatedHost ? { simulatedHost: String(snippet.simulatedHost) } : {}),
    ...(snippet.simulatedCwd ? { simulatedCwd: String(snippet.simulatedCwd) } : {}),
    ...(snippet.simulatedComment ? { simulatedComment: String(snippet.simulatedComment) } : {}),
    copyCount: 0,
    createdAt: snippet.createdAt || now,
    updatedAt: now,
  };

  const updated = [itemToSave, ...existing];
  const dir = path.dirname(targets.dataFile);
  if (!fsImpl.existsSync(dir)) {
    fsImpl.mkdirSync(dir, { recursive: true });
  }
  fsImpl.writeFileSync(targets.dataFile, JSON.stringify(updated, null, 2), 'utf8');

  return {
    saved: true,
    duplicate: false,
    destination: 'file',
    dataFile: targets.dataFile,
    snippet: itemToSave,
  };
}

/**
 * Creates a readline interface with line buffering, falling back to /dev/tty when stdin was piped.
 */
export function createInteractivePromptIO(customStreams) {
  let rl;
  let outputStream;
  let extraCleanup = null;

  if (customStreams && customStreams.input) {
    outputStream = customStreams.output || process.stdout;
    rl = readline.createInterface({
      input: customStreams.input,
      output: outputStream,
    });
  } else if (process.stdin.isTTY) {
    outputStream = process.stdout;
    rl = readline.createInterface({
      input: process.stdin,
      output: outputStream,
    });
  } else {
    // When stdin is piped (e.g. `!! | devvault capture`), open /dev/tty for interactive prompts
    try {
      const ttyFd = fs.openSync('/dev/tty', 'r');
      const ttyInput = fs.createReadStream(null, { fd: ttyFd, autoClose: true });
      outputStream = process.stdout;
      rl = readline.createInterface({
        input: ttyInput,
        output: outputStream,
      });
      extraCleanup = () => ttyInput.destroy();
    } catch {
      return null;
    }
  }

  const lineQueue = [];
  const waitingResolvers = [];
  let isClosed = false;

  rl.on('line', (line) => {
    if (waitingResolvers.length > 0) {
      const resolve = waitingResolvers.shift();
      resolve(line);
    } else {
      lineQueue.push(line);
    }
  });

  rl.on('close', () => {
    isClosed = true;
    while (waitingResolvers.length > 0) {
      const resolve = waitingResolvers.shift();
      resolve('');
    }
  });

  const ask = (question) => {
    if (lineQueue.length > 0) {
      if (question && outputStream) outputStream.write(question);
      return Promise.resolve(lineQueue.shift());
    }
    if (isClosed) {
      return Promise.resolve('');
    }
    if (question && outputStream) outputStream.write(question);
    return new Promise((resolve) => {
      waitingResolvers.push(resolve);
    });
  };

  return {
    rl,
    ask,
    close: () => {
      rl.close();
      extraCleanup?.();
    },
  };
}

export function askLine(ioOrRl, question) {
  if (ioOrRl && typeof ioOrRl.ask === 'function') {
    return ioOrRl.ask(question);
  }
  return new Promise((resolve) => {
    ioOrRl.question(question, (answer) => resolve(answer));
  });
}

export async function askMultiline(ioOrRl, headerText, log = console.log) {
  log(headerText);
  const lines = [];
  while (true) {
    const line = await askLine(ioOrRl, '> ');
    if (line.trim() === '.') break;
    lines.push(line);
  }
  return lines.join('\n').replace(/\n+$/, '');
}

function normalizeChoice(value, allowed, fallback) {
  const lower = String(value || '').trim().toLowerCase();
  return allowed.includes(lower) ? lower : fallback;
}

function parseTagsInput(raw, fallbackTags) {
  if (raw === undefined) return fallbackTags;
  const trimmed = String(raw).trim();
  if (!trimmed) return fallbackTags;
  return Array.from(
    new Set(
      trimmed
        .split(',')
        .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
        .filter(Boolean)
    )
  );
}

function suggestTitleFromCommand(command) {
  const singleLine = String(command || '').split('\n')[0].trim();
  if (!singleLine) return 'Captured CLI Command';
  return singleLine.length > 64 ? `${singleLine.slice(0, 61)}...` : singleLine;
}

/**
 * Full CLI capture workflow: detects previous command & output, prompts for missing fields,
 * and persists the entry to DevVault (API server or local devvault-data.json).
 */
export async function runCaptureFlow({
  flags = {},
  pipedOutput = '',
  io: providedIo,
  env = process.env,
  cwd = process.cwd(),
  homeDir = os.homedir(),
  platform: osPlatform = process.platform,
  fetchImpl = fetch,
  log = console.log,
  errorLog = console.error,
  colors = {
    reset: '',
    bold: '',
    dim: '',
    cyan: '',
    green: '',
    yellow: '',
    red: '',
  },
} = {}) {
  const c = colors;
  const printOutputPreview = (output) => {
    if (!output) return;
    const lines = output.split('\n');
    const preview = lines.slice(0, 8);
    log(`${c.dim}┌─ Captured Output (${lines.length} line${lines.length === 1 ? '' : 's'}) ─────────────────${c.reset}`);
    for (const line of preview) {
      log(`${c.dim}│${c.reset} ${line}`);
    }
    if (lines.length > 8) {
      log(`${c.dim}│ ... (${lines.length - 8} more line${lines.length - 8 === 1 ? '' : 's'})${c.reset}`);
    }
    log(`${c.dim}└───────────────────────────────────────────────────${c.reset}`);
  };

  const detected = flags.cmd ? null : detectPreviousCommand({ env, homeDir, platform: osPlatform });

  let command = flags.cmd ? flags.cmd.trim() : detected?.command || '';
  let expectedOutput =
    flags.output !== undefined
      ? stripAnsi(flags.output)
      : pipedOutput
        ? pipedOutput
        : detected?.source === 'last-run' && detected.output
          ? stripAnsi(detected.output)
          : '';
  let outputSource =
    flags.output !== undefined
      ? 'flag'
      : pipedOutput
        ? 'stdin'
        : detected?.source === 'last-run' && detected.output
          ? 'last-run'
          : '';

  let terminalMeta = buildTerminalMetadata({
    user: detected?.simulatedUser,
    host: detected?.simulatedHost,
    cwd: detected?.simulatedCwd || cwd,
    homeDir,
    durationMs: detected?.durationMs,
  });

  if (!expectedOutput && command && !flags.rerun) {
    const tmuxCaptured = captureTmuxOutput(command, env);
    if (tmuxCaptured) {
      expectedOutput = tmuxCaptured;
      outputSource = 'tmux';
    }
  }

  const io = providedIo !== undefined ? providedIo : flags.yes ? null : createInteractivePromptIO();
  const shouldCloseIo = providedIo === undefined && Boolean(io);

  try {
    log(`\n${c.bold}${c.cyan}⚡ DevVault Command Capture${c.reset}`);

    if (!command) {
      if (!io) {
        errorLog(
          `${c.red}Error:${c.reset} Could not auto-detect the previously ran command. Pass ${c.cyan}--cmd "<command>"${c.reset}.`
        );
        return { exitCode: 1, saved: false };
      }
      log(`${c.yellow}Could not auto-detect a previous command from shell history.${c.reset}`);
      while (!command) {
        command = (await askLine(io, `${c.bold}Command * (required):${c.reset} `)).trim();
      }
    } else {
      const sourceLabel = flags.cmd
        ? 'provided via --cmd'
        : detected?.source === 'last-run'
          ? 'from devvault run'
          : detected?.source === 'shell-hook'
            ? 'from shell hook'
            : detected?.source === 'history'
              ? `from ${path.basename(detected.historyFile)}`
              : 'detected';
      log(`${c.dim}Detected previous command (${sourceLabel}):${c.reset}`);
      log(`  ${c.green}$ ${command}${c.reset}\n`);
    }

    if (flags.rerun && !expectedOutput) {
      log(`${c.cyan}Re-running command to capture output...${c.reset}\n`);
      const runRes = await runAndCaptureCommand(command, {
        cwd,
        env,
        homeDir,
        streamOutput: true,
        saveState: false,
      });
      expectedOutput = runRes.output;
      outputSource = `re-run (exit ${runRes.exitCode}, ${runRes.executionDuration})`;
      terminalMeta = buildTerminalMetadata({
        cwd,
        homeDir,
        durationMs: runRes.durationMs,
      });
      log('');
    }

    if (io) {
      const editedCmd = (
        await askLine(io, `${c.bold}Command${c.reset} ${c.dim}(Enter to keep, or type replacement)${c.reset}: `)
      ).trim();
      if (editedCmd && editedCmd !== command) {
        command = editedCmd;
      }

      if (flags.output === undefined) {
        if (expectedOutput) {
          log('');
          printOutputPreview(expectedOutput);
          const ans = (
            await askLine(
              io,
              `${c.bold}Use captured output (${outputSource})?${c.reset} [Y/r(e-run)/p(aste)/c(lear)] (Y): `
            )
          )
            .trim()
            .toLowerCase();

          if (ans === 'r' || ans === 'rerun') {
            log('');
            const runRes = await runAndCaptureCommand(command, {
              cwd,
              env,
              homeDir,
              streamOutput: true,
              saveState: false,
            });
            expectedOutput = runRes.output;
            terminalMeta = buildTerminalMetadata({
              cwd,
              homeDir,
              durationMs: runRes.durationMs,
            });
            log('');
          } else if (ans === 'p' || ans === 'paste') {
            expectedOutput = await askMultiline(
              io,
              `${c.dim}Paste/type output below. Enter a single "." on its own line to finish:${c.reset}`,
              log
            );
          } else if (ans === 'c' || ans === 'clear' || ans === 'n') {
            expectedOutput = '';
          }
        } else if (!flags.noRerun) {
          log(`${c.yellow}No output was captured automatically for this command.${c.reset}`);
          log(`  ${c.cyan}[1]${c.reset} Re-run command now and capture stdout/stderr & timing`);
          log(`  ${c.cyan}[2]${c.reset} Paste / type output manually`);
          log(`  ${c.cyan}[3]${c.reset} Read output from clipboard`);
          log(`  ${c.cyan}[4]${c.reset} Skip (leave output empty)`);
          const choice = (await askLine(io, `${c.bold}Choose [1-4]${c.reset} (4): `)).trim();

          if (choice === '1' || choice.toLowerCase() === 'r') {
            log('');
            const runRes = await runAndCaptureCommand(command, {
              cwd,
              env,
              homeDir,
              streamOutput: true,
              saveState: false,
            });
            expectedOutput = runRes.output;
            terminalMeta = buildTerminalMetadata({
              cwd,
              homeDir,
              durationMs: runRes.durationMs,
            });
            log(
              `\n${c.green}✔ Captured ${expectedOutput ? `${expectedOutput.split('\n').length} line(s)` : 'empty output'} in ${runRes.executionDuration}${c.reset}`
            );
          } else if (choice === '2' || choice.toLowerCase() === 'p') {
            expectedOutput = await askMultiline(
              io,
              `${c.dim}Paste/type output below. Enter a single "." on its own line to finish:${c.reset}`,
              log
            );
          } else if (choice === '3' || choice.toLowerCase() === 'c') {
            const clip = readSystemClipboard();
            if (clip) {
              expectedOutput = clip;
              printOutputPreview(expectedOutput);
            } else {
              log(`${c.yellow}Clipboard was empty or no clipboard utility was available.${c.reset}`);
            }
          }
        }
      }
    }

    const inferred = inferCommandMetadata(command, { shell: env.SHELL || '' });

    let title = flags.title ? flags.title.trim() : '';
    let type = flags.type
      ? normalizeChoice(flags.type, ['command', 'recipe', 'snippet'], inferred.type)
      : inferred.type;
    let category = flags.category ? flags.category.trim() : inferred.category;
    let description = flags.description !== undefined ? flags.description.trim() : '';
    let tags = parseTagsInput(flags.tags, inferred.tags);
    let language = flags.language ? flags.language.trim().toLowerCase() : inferred.language;
    let platform = flags.platform
      ? normalizeChoice(flags.platform, ['all', 'linux', 'macos', 'windows'], 'all')
      : 'all';
    let isPrivate = flags.isPrivate !== undefined ? Boolean(flags.isPrivate) : false;
    let starred = flags.starred !== undefined ? Boolean(flags.starred) : false;
    let simulatedComment = flags.comment ? flags.comment.trim() : '';

    if (io) {
      log(`\n${c.bold}Enter DevVault entry details:${c.reset}`);
      const suggestedTitle = suggestTitleFromCommand(command);
      while (!title) {
        const answer = (
          await askLine(io, `${c.bold}Title *${c.reset} ${c.dim}[${suggestedTitle}]${c.reset}: `)
        ).trim();
        title = answer || suggestedTitle;
      }

      if (!flags.type) {
        const typeAns = await askLine(
          io,
          `${c.bold}Type${c.reset} [command/recipe/snippet] ${c.dim}(${type})${c.reset}: `
        );
        if (typeAns.trim()) {
          type = normalizeChoice(typeAns, ['command', 'recipe', 'snippet'], type);
        }
      }

      if (!flags.category) {
        const catAns = (
          await askLine(io, `${c.bold}Category${c.reset} ${c.dim}(${category})${c.reset}: `)
        ).trim();
        if (catAns) category = catAns;
      }

      if (flags.description === undefined) {
        description = (
          await askLine(io, `${c.bold}Description${c.reset} ${c.dim}(optional)${c.reset}: `)
        ).trim();
      }

      if (flags.tags === undefined) {
        const defaultTagsStr = tags.join(', ');
        const tagsAns = await askLine(
          io,
          `${c.bold}Tags${c.reset} ${c.dim}(comma-separated) [${defaultTagsStr}]${c.reset}: `
        );
        if (tagsAns.trim()) {
          tags = parseTagsInput(tagsAns, tags);
        }
      }

      if (!flags.language) {
        const langAns = (
          await askLine(io, `${c.bold}Language / Shell${c.reset} ${c.dim}(${language})${c.reset}: `)
        ).trim();
        if (langAns) language = langAns.toLowerCase();
      }

      if (!flags.platform) {
        const platAns = await askLine(
          io,
          `${c.bold}Platform${c.reset} [all/linux/macos/windows] ${c.dim}(${platform})${c.reset}: `
        );
        if (platAns.trim()) {
          platform = normalizeChoice(platAns, ['all', 'linux', 'macos', 'windows'], platform);
        }
      }

      if (flags.isPrivate === undefined) {
        const visAns = (
          await askLine(
            io,
            `${c.bold}Visibility${c.reset} [public/private] ${c.dim}(${isPrivate ? 'private' : 'public'})${c.reset}: `
          )
        )
          .trim()
          .toLowerCase();
        if (visAns === 'private' || visAns === 'p' || visAns === 'yes') isPrivate = true;
        else if (visAns === 'public') isPrivate = false;
      }

      if (flags.starred === undefined) {
        const starAns = (await askLine(io, `${c.bold}Star this entry?${c.reset} [y/N]: `))
          .trim()
          .toLowerCase();
        starred = starAns === 'y' || starAns === 'yes';
      }

      if (flags.comment === undefined && type !== 'snippet') {
        simulatedComment = (
          await askLine(
            io,
            `${c.bold}Terminal comment${c.reset} ${c.dim}(optional # note shown in emulator/card)${c.reset}: `
          )
        ).trim();
      }
    } else if (!title) {
      title = suggestTitleFromCommand(command);
    }

    const snippet = {
      title,
      content: command,
      type,
      language,
      description,
      tags,
      category,
      platform,
      starred,
      isPrivate,
      ...(expectedOutput ? { expectedOutput } : {}),
      ...(terminalMeta.executionDuration ? { executionDuration: terminalMeta.executionDuration } : {}),
      ...(terminalMeta.simulatedPrompt ? { simulatedPrompt: terminalMeta.simulatedPrompt } : {}),
      ...(terminalMeta.simulatedUser ? { simulatedUser: terminalMeta.simulatedUser } : {}),
      ...(terminalMeta.simulatedHost ? { simulatedHost: terminalMeta.simulatedHost } : {}),
      ...(terminalMeta.simulatedCwd ? { simulatedCwd: terminalMeta.simulatedCwd } : {}),
      ...(simulatedComment ? { simulatedComment } : {}),
    };

    if (io) {
      log(`\n${c.dim}───────────────────────────────────────────────────${c.reset}`);
      log(`${c.bold}Title:${c.reset}       ${snippet.title}`);
      log(`${c.bold}Type:${c.reset}        ${snippet.type.toUpperCase()} (${snippet.language} • ${snippet.platform})`);
      log(`${c.bold}Category:${c.reset}    ${snippet.category}`);
      log(`${c.bold}Tags:${c.reset}        ${snippet.tags.map((t) => `#${t}`).join(' ') || '(none)'}`);
      log(`${c.bold}Visibility:${c.reset}  ${snippet.isPrivate ? '🔒 Private' : '🌐 Public'}${snippet.starred ? ' • ★ Starred' : ''}`);
      log(`${c.bold}Command:${c.reset}     ${snippet.content}`);
      if (snippet.expectedOutput) {
        const lineCount = snippet.expectedOutput.split('\n').length;
        log(`${c.bold}Output:${c.reset}      ${lineCount} line${lineCount === 1 ? '' : 's'} captured${snippet.executionDuration ? ` (${snippet.executionDuration})` : ''}`);
      } else {
        log(`${c.bold}Output:${c.reset}      ${c.dim}(none)${c.reset}`);
      }
      log(`${c.dim}───────────────────────────────────────────────────${c.reset}`);

      const confirm = (await askLine(io, `${c.bold}Save to DevVault?${c.reset} [Y/n]: `))
        .trim()
        .toLowerCase();
      if (confirm === 'n' || confirm === 'no') {
        log(`${c.yellow}Capture cancelled. Nothing was saved.${c.reset}`);
        return { exitCode: 0, saved: false, cancelled: true };
      }
    }

    const saveOpts = {
      serverUrl: flags.serverUrl,
      token: flags.token,
      dataFile: flags.dataFile,
      allowDuplicate: flags.allowDuplicate,
      env,
      cwd,
      homeDir,
      platform: osPlatform,
      fetchImpl,
    };

    let result = await saveCapturedCommandToDevVault(snippet, saveOpts);

    if (result.duplicate && io && !flags.allowDuplicate) {
      log(`\n${c.yellow}⚠ Duplicate detected:${c.reset} ${result.reason}`);
      const force = (await askLine(io, `${c.bold}Add anyway?${c.reset} [y/N]: `)).trim().toLowerCase();
      if (force === 'y' || force === 'yes') {
        result = await saveCapturedCommandToDevVault(snippet, {
          ...saveOpts,
          allowDuplicate: true,
        });
      }
    }

    if (result.duplicate) {
      log(`\n${c.yellow}⚠ Skipped duplicate:${c.reset} ${result.reason}`);
      log(`${c.dim}Pass --allow-duplicate to save it anyway.${c.reset}`);
      return { exitCode: 2, saved: false, duplicate: true, result };
    }

    if (result.saved) {
      const targetDesc =
        result.destination === 'api'
          ? `DevVault API (${result.serverUrl})`
          : `DevVault vault file (${result.dataFile})`;
      log(`\n${c.green}✔ Added "${result.snippet.title}" to ${targetDesc}${c.reset}`);
      log(`${c.dim}  ID: ${result.snippet.id}${c.reset}\n`);
      return { exitCode: 0, saved: true, result };
    }

    return { exitCode: 1, saved: false, result };
  } finally {
    if (shouldCloseIo) {
      io.close();
    }
  }
}

/**
 * Generates shell integration code for bash, zsh, fish, or powershell.
 */
export function generateShellInit(shellName) {
  const normalized = String(shellName || 'bash').toLowerCase().trim();

  if (normalized === 'zsh') {
    return `# DevVault Shell Integration (zsh)
# Add to ~/.zshrc: eval "$(devvault init zsh)"

zmodload -F zsh/datetime p:EPOCHREALTIME 2>/dev/null || true

__devvault_preexec() {
  __DV_LAST_CMD="$1"
  if [ -n "$EPOCHREALTIME" ]; then
    __DV_CMD_START_MS=$(( \${EPOCHREALTIME/./} / 1000 ))
  else
    __DV_CMD_START_MS=0
  fi
}

__devvault_precmd() {
  local exit_code=$?
  if [ -n "$__DV_LAST_CMD" ]; then
    case "$__DV_LAST_CMD" in
      devvault*|dv\ *|dv|dvr\ *) ;;
      *)
        local now_ms=0
        if [ -n "$EPOCHREALTIME" ]; then
          now_ms=$(( \${EPOCHREALTIME/./} / 1000 ))
        fi
        local dur_ms=0
        if [ "$now_ms" -gt 0 ] && [ "\${__DV_CMD_START_MS:-0}" -gt 0 ]; then
          dur_ms=$(( now_ms - __DV_CMD_START_MS ))
        fi
        local state_dir="\${DEVVAULT_STATE_DIR:-$HOME/.devvault}"
        mkdir -p "$state_dir" 2>/dev/null
        DEVVAULT_HOOK_CMD="$__DV_LAST_CMD" DEVVAULT_HOOK_EXIT="$exit_code" DEVVAULT_HOOK_DUR="$dur_ms" node -e '
          const fs = require("fs"), os = require("os"), path = require("path");
          const out = {
            command: process.env.DEVVAULT_HOOK_CMD,
            exitCode: Number(process.env.DEVVAULT_HOOK_EXIT || 0),
            durationMs: Number(process.env.DEVVAULT_HOOK_DUR || 0),
            timestamp: Date.now(),
            simulatedUser: os.userInfo().username,
            simulatedHost: os.hostname(),
            simulatedCwd: process.cwd().replace(os.homedir(), "~"),
          };
          fs.writeFileSync(path.join(process.env.DEVVAULT_STATE_DIR || path.join(os.homedir(), ".devvault"), "last-command.json"), JSON.stringify(out, null, 2));
        ' 2>/dev/null
        ;;
    esac
    unset __DV_LAST_CMD __DV_CMD_START_MS
  fi
}

autoload -Uz add-zsh-hook
add-zsh-hook preexec __devvault_preexec
add-zsh-hook precmd __devvault_precmd

# Run a command while recording stdout/stderr + timing for immediate capture
dvr() { devvault run -- "$@"; }
alias dv-capture='devvault capture'
`;
  }

  if (normalized === 'fish') {
    return `# DevVault Shell Integration (fish)
# Add to ~/.config/fish/config.fish: devvault init fish | source

function __devvault_postexec --on-event fish_postexec
  set -l cmd "$argv[1]"
  set -l exit_code $status
  set -l dur_ms $CMD_DURATION
  if test -z "$cmd"; return; end
  if string match -qr '^(devvault|dv|dvr)(\\s|$)' -- "$cmd"; return; end
  set -l state_dir (set -q DEVVAULT_STATE_DIR; and echo $DEVVAULT_STATE_DIR; or echo "$HOME/.devvault")
  mkdir -p "$state_dir" 2>/dev/null
  env DEVVAULT_HOOK_CMD="$cmd" DEVVAULT_HOOK_EXIT="$exit_code" DEVVAULT_HOOK_DUR="$dur_ms" node -e '
    const fs = require("fs"), os = require("os"), path = require("path");
    const out = {
      command: process.env.DEVVAULT_HOOK_CMD,
      exitCode: Number(process.env.DEVVAULT_HOOK_EXIT || 0),
      durationMs: Number(process.env.DEVVAULT_HOOK_DUR || 0),
      timestamp: Date.now(),
      simulatedUser: os.userInfo().username,
      simulatedHost: os.hostname(),
      simulatedCwd: process.cwd().replace(os.homedir(), "~"),
    };
    fs.writeFileSync(path.join(process.env.DEVVAULT_STATE_DIR || path.join(os.homedir(), ".devvault"), "last-command.json"), JSON.stringify(out, null, 2));
  ' 2>/dev/null
end

function dvr
  devvault run -- $argv
end
alias dv-capture='devvault capture'
`;
  }

  if (normalized === 'pwsh' || normalized === 'powershell') {
    return `# DevVault Shell Integration (PowerShell)
# Add to $PROFILE: Invoke-Expression (& devvault init pwsh | Out-String)

function dvr {
  devvault run -- ($args -join ' ')
}
Set-Alias -Name dv-capture -Value "devvault"
`;
  }

  // Default: bash
  return `# DevVault Shell Integration (bash)
# Add to ~/.bashrc: eval "$(devvault init bash)"

__devvault_now_ms() {
  local ts
  ts="$(date +%s%3N 2>/dev/null)"
  case "$ts" in
    *[!0-9]*|"") echo "$(($(date +%s) * 1000))" ;;
    *) echo "$ts" ;;
  esac
}

__devvault_preexec() {
  case "$BASH_COMMAND" in
    __devvault_*|PROMPT_COMMAND*) return ;;
  esac
  if [ -z "$__DV_IN_PROMPT" ] && [ -z "$__DV_RAN" ]; then
    __DV_RAN=1
    __DV_CMD_START_MS="$(__devvault_now_ms)"
  fi
}

__devvault_precmd() {
  local exit_code=$?
  __DV_IN_PROMPT=1
  if [ -n "$__DV_RAN" ]; then
    local last_cmd
    last_cmd="$(HISTTIMEFORMAT= fc -ln -1 2>/dev/null | sed 's/^[[:space:]]*//')"
    if [ -n "$last_cmd" ]; then
      case "$last_cmd" in
        devvault*|dv\ *|dv|dvr\ *) ;;
        *)
          local now_ms="$(__devvault_now_ms)"
          local dur_ms=$(( now_ms - \${__DV_CMD_START_MS:-$now_ms} ))
          local state_dir="\${DEVVAULT_STATE_DIR:-$HOME/.devvault}"
          mkdir -p "$state_dir" 2>/dev/null
          DEVVAULT_HOOK_CMD="$last_cmd" DEVVAULT_HOOK_EXIT="$exit_code" DEVVAULT_HOOK_DUR="$dur_ms" node -e '
            const fs = require("fs"), os = require("os"), path = require("path");
            const out = {
              command: process.env.DEVVAULT_HOOK_CMD,
              exitCode: Number(process.env.DEVVAULT_HOOK_EXIT || 0),
              durationMs: Number(process.env.DEVVAULT_HOOK_DUR || 0),
              timestamp: Date.now(),
              simulatedUser: os.userInfo().username,
              simulatedHost: os.hostname(),
              simulatedCwd: process.cwd().replace(os.homedir(), "~"),
            };
            fs.writeFileSync(path.join(process.env.DEVVAULT_STATE_DIR || path.join(os.homedir(), ".devvault"), "last-command.json"), JSON.stringify(out, null, 2));
          ' 2>/dev/null
          ;;
      esac
    fi
    unset __DV_RAN __DV_CMD_START_MS
  fi
  unset __DV_IN_PROMPT
}

trap '__devvault_preexec' DEBUG
if [[ ";$PROMPT_COMMAND;" != *";__devvault_precmd;"* ]]; then
  PROMPT_COMMAND="__devvault_precmd\${PROMPT_COMMAND:+; $PROMPT_COMMAND}"
fi

# Run a command while recording stdout/stderr + timing for immediate capture
dvr() { devvault run -- "$@"; }
alias dv-capture='devvault capture'
`;
}

export const SHELL_BLOCK_START = '# >>> DevVault CLI >>>';
export const SHELL_BLOCK_END = '# <<< DevVault CLI <<<';

/**
 * Normalizes a shell name to one of: bash | zsh | fish | pwsh.
 */
export function normalizeShellName(shellName, { env = process.env, platform = process.platform } = {}) {
  const raw = String(shellName || path.basename(env.SHELL || '') || (platform === 'win32' ? 'pwsh' : 'bash'))
    .toLowerCase()
    .trim();
  if (raw.includes('zsh')) return 'zsh';
  if (raw.includes('fish')) return 'fish';
  if (raw.includes('pwsh') || raw.includes('powershell')) return 'pwsh';
  return 'bash';
}

/**
 * Resolves the shell name and rc/profile file path for CLI shell integration.
 */
export function resolveShellTarget({
  shell,
  rcPath,
  env = process.env,
  homeDir = os.homedir(),
  platform = process.platform,
  fsImpl = fs,
} = {}) {
  const resolvedShell = normalizeShellName(shell, { env, platform });
  if (rcPath) {
    return { shell: resolvedShell, rcPath: path.resolve(rcPath) };
  }

  if (resolvedShell === 'zsh') {
    const zdotdir = env.ZDOTDIR || homeDir;
    return { shell: resolvedShell, rcPath: path.join(zdotdir, '.zshrc') };
  }
  if (resolvedShell === 'fish') {
    const xdgConfig = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
    return { shell: resolvedShell, rcPath: path.join(xdgConfig, 'fish', 'config.fish') };
  }
  if (resolvedShell === 'pwsh') {
    if (platform === 'win32') {
      return {
        shell: resolvedShell,
        rcPath: path.join(homeDir, 'Documents', 'PowerShell', 'Microsoft.PowerShell_profile.ps1'),
      };
    }
    const xdgConfig = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
    return {
      shell: resolvedShell,
      rcPath: path.join(xdgConfig, 'powershell', 'Microsoft.PowerShell_profile.ps1'),
    };
  }

  // bash
  const bashrc = path.join(homeDir, '.bashrc');
  const bashProfile = path.join(homeDir, '.bash_profile');
  if (platform === 'darwin' && !fsImpl.existsSync(bashrc) && fsImpl.existsSync(bashProfile)) {
    return { shell: resolvedShell, rcPath: bashProfile };
  }
  return { shell: resolvedShell, rcPath: bashrc };
}

/**
 * Builds the idempotent managed shell integration block for rc/profile files.
 */
export function buildManagedShellBlock(shellName, binPath = path.join(REPO_ROOT, 'bin', 'devvault.mjs')) {
  const shell = normalizeShellName(shellName);
  const escapedBin = binPath.replace(/"/g, '\\"');

  if (shell === 'fish') {
    return [
      SHELL_BLOCK_START,
      'if not type -q devvault',
      `  function devvault; node "${escapedBin}" $argv; end`,
      `  function dv; node "${escapedBin}" $argv; end`,
      'end',
      `node "${escapedBin}" init fish | source`,
      SHELL_BLOCK_END,
    ].join('\n');
  }

  if (shell === 'pwsh') {
    return [
      SHELL_BLOCK_START,
      'if (-not (Get-Command devvault -ErrorAction SilentlyContinue)) {',
      `  function devvault { node "${escapedBin}" @args }`,
      `  function dv { node "${escapedBin}" @args }`,
      '}',
      `Invoke-Expression (& node "${escapedBin}" init pwsh | Out-String)`,
      SHELL_BLOCK_END,
    ].join('\n');
  }

  return [
    SHELL_BLOCK_START,
    'if ! command -v devvault >/dev/null 2>&1; then',
    `  devvault() { node "${escapedBin}" "$@"; }`,
    `  dv() { node "${escapedBin}" "$@"; }`,
    'fi',
    `eval "$(node "${escapedBin}" init ${shell})"`,
    SHELL_BLOCK_END,
  ].join('\n');
}

/**
 * Strips any existing DevVault CLI managed block from rc file content.
 */
export function stripManagedShellBlock(content) {
  const escapedStart = SHELL_BLOCK_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedEnd = SHELL_BLOCK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blockRegex = new RegExp(`\\n?${escapedStart}[\\s\\S]*?${escapedEnd}\\n?`, 'g');
  const hadBlock = blockRegex.test(content);
  const stripped = content.replace(blockRegex, '\n').replace(/\n{3,}/g, '\n\n').trimEnd();
  return { hadBlock, content: stripped ? `${stripped}\n` : '' };
}

/**
 * Installs, updates, or removes the DevVault CLI managed block in a shell rc/profile file.
 */
export function installShellIntegration(options = {}) {
  const {
    shell,
    rcPath,
    binPath = path.join(REPO_ROOT, 'bin', 'devvault.mjs'),
    uninstall = false,
    dryRun = false,
    env = process.env,
    homeDir = os.homedir(),
    platform = process.platform,
    fsImpl = fs,
  } = options;

  const target = resolveShellTarget({ shell, rcPath, env, homeDir, platform, fsImpl });
  const existing = fsImpl.existsSync(target.rcPath) ? fsImpl.readFileSync(target.rcPath, 'utf8') : '';
  const { hadBlock, content: baseContent } = stripManagedShellBlock(existing);

  if (uninstall) {
    if (hadBlock && !dryRun) {
      fsImpl.writeFileSync(target.rcPath, baseContent, 'utf8');
    }
    return {
      action: hadBlock ? 'removed' : 'not-installed',
      shell: target.shell,
      rcPath: target.rcPath,
      changed: hadBlock,
      dryRun,
    };
  }

  const block = buildManagedShellBlock(target.shell, binPath);
  const nextContent = baseContent ? `${baseContent}\n${block}\n` : `${block}\n`;
  const changed = nextContent !== existing;

  if (changed && !dryRun) {
    fsImpl.mkdirSync(path.dirname(target.rcPath), { recursive: true });
    fsImpl.writeFileSync(target.rcPath, nextContent, 'utf8');
  }

  return {
    action: hadBlock ? 'updated' : 'installed',
    shell: target.shell,
    rcPath: target.rcPath,
    block,
    changed,
    dryRun,
  };
}

/**
 * Inspects current DevVault CLI integration status (shell rc, state files, PATH).
 */
export function getCliIntegrationStatus(options = {}) {
  const {
    shell,
    rcPath,
    env = process.env,
    homeDir = os.homedir(),
    platform = process.platform,
    fsImpl = fs,
  } = options;

  const target = resolveShellTarget({ shell, rcPath, env, homeDir, platform, fsImpl });
  const rcExists = fsImpl.existsSync(target.rcPath);
  const rcContent = rcExists ? fsImpl.readFileSync(target.rcPath, 'utf8') : '';
  const shellHookInstalled =
    rcContent.includes(SHELL_BLOCK_START) || rcContent.includes('devvault init');

  const lastRunPath = getLastRunFilePath({ env, homeDir });
  const lastCmdPath = getLastCommandFilePath({ env, homeDir });

  let inPath = false;
  const pathDirs = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const candidate = path.join(dir, platform === 'win32' ? 'devvault.cmd' : 'devvault');
    if (fsImpl.existsSync(candidate)) {
      inPath = true;
      break;
    }
  }

  return {
    shell: target.shell,
    rcPath: target.rcPath,
    rcExists,
    shellHookInstalled,
    inPath,
    lastRunExists: fsImpl.existsSync(lastRunPath),
    lastCommandExists: fsImpl.existsSync(lastCmdPath),
    stateDir: getDevVaultStateDir({ env, homeDir }),
  };
}
