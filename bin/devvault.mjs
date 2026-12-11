#!/usr/bin/env node

/**
 * DevVault CLI
 * Capture the previously executed CLI command and its output, prompt for
 * metadata (title, category, description, tags, visibility, etc.), and save
 * directly to the DevVault application.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  askLine,
  askMultiline,
  buildTerminalMetadata,
  captureTmuxOutput,
  createInteractivePromptIO,
  detectPreviousCommand,
  formatDuration,
  generateShellInit,
  inferCommandMetadata,
  readSystemClipboard,
  runAndCaptureCommand,
  saveCapturedCommandToDevVault,
  stripAnsi,
} from '../scripts/captureLib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_FILE = path.join(__dirname, '..', 'package.json');

const USE_COLOR = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const c = {
  reset: USE_COLOR ? '\x1b[0m' : '',
  bold: USE_COLOR ? '\x1b[1m' : '',
  dim: USE_COLOR ? '\x1b[2m' : '',
  cyan: USE_COLOR ? '\x1b[36m' : '',
  green: USE_COLOR ? '\x1b[32m' : '',
  yellow: USE_COLOR ? '\x1b[33m' : '',
  red: USE_COLOR ? '\x1b[31m' : '',
  magenta: USE_COLOR ? '\x1b[35m' : '',
};

function getVersion() {
  try {
    return JSON.parse(fs.readFileSync(PKG_FILE, 'utf8')).version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function printHelp() {
  console.log(`
${c.bold}${c.cyan}⚡ DevVault CLI${c.reset} ${c.dim}(v${getVersion()})${c.reset}
Capture the previous command & its output, fill in metadata, and add it to DevVault.

${c.bold}Usage:${c.reset}
  devvault [capture] [options]       Capture previous command + output & prompt for details
  devvault run -- <command...>       Run a command while recording stdout/stderr & timing
  devvault init <bash|zsh|fish|pwsh> Print shell integration script (hook + dvr helper)

${c.bold}Capture Options:${c.reset}
  -c, --cmd <command>        Specify command explicitly instead of reading shell history
  -o, --output <text>        Specify captured output explicitly
  --rerun                    Re-run the detected command automatically to capture output
  --no-rerun                 Do not offer to re-run the detected command
  -t, --title <title>        Entry title (required in DevVault)
  --type <type>              Entry type: command | recipe | snippet
  --category <name>          Category (e.g. Git, Docker, Kubernetes, System)
  -d, --description <text>   Description / notes
  --tags <a,b,c>             Comma-separated tags
  --language <lang>          Language / shell (e.g. bash, zsh, powershell)
  --platform <target>        Platform: all | linux | macos | windows (default: all)
  --private / --public       Visibility (default: public)
  --star                     Mark entry as starred
  --comment <text>           Optional # terminal comment for Terminal Emulator & Social Cards
  -y, --yes                  Accept smart defaults without prompting for unspecified fields
  --server <url>             DevVault API server URL (auto-detected by default)
  --token <token>            Bearer token for authenticated API server
  --data-file <path>         Write directly to a specific devvault-data.json file
  --allow-duplicate          Save even if an identical command already exists
  -h, --help                 Show this help message
  -v, --version              Show CLI version

${c.bold}Examples:${c.reset}
  ${c.dim}# Run a command normally, then capture it (auto-reads tmux/history & offers live capture):${c.reset}
  git log --oneline -5
  devvault capture

  ${c.dim}# Or wrap execution once to record exact output & duration:${c.reset}
  devvault run -- docker ps -a
  devvault capture

  ${c.dim}# Pipe output directly while keeping interactive prompts:${c.reset}
  !! | devvault capture

  ${c.dim}# Enable lightweight shell tracking in ~/.bashrc or ~/.zshrc:${c.reset}
  eval "$(devvault init bash)"
`);
}

function parseArgs(argv) {
  const flags = {
    tags: undefined,
    allowDuplicate: false,
    yes: false,
    rerun: false,
    noRerun: false,
    starred: undefined,
    isPrivate: undefined,
    help: false,
    version: false,
  };
  const positional = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      flags.passthrough = argv.slice(i + 1);
      break;
    }

    const readValue = (flagName) => {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) return arg.slice(eqIdx + 1);
      if (i + 1 < argv.length) return argv[++i];
      throw new Error(`Missing value for ${flagName}`);
    };

    if (arg === '-h' || arg === '--help') flags.help = true;
    else if (arg === '-v' || arg === '--version') flags.version = true;
    else if (arg === '-y' || arg === '--yes') flags.yes = true;
    else if (arg === '--rerun') flags.rerun = true;
    else if (arg === '--no-rerun') flags.noRerun = true;
    else if (arg === '--private') flags.isPrivate = true;
    else if (arg === '--public') flags.isPrivate = false;
    else if (arg === '--star' || arg === '--starred') flags.starred = true;
    else if (arg === '--allow-duplicate') flags.allowDuplicate = true;
    else if (arg === '-c' || arg === '--cmd' || arg.startsWith('--cmd=')) flags.cmd = readValue('--cmd');
    else if (arg === '-o' || arg === '--output' || arg.startsWith('--output='))
      flags.output = readValue('--output');
    else if (arg === '-t' || arg === '--title' || arg.startsWith('--title='))
      flags.title = readValue('--title');
    else if (arg === '--type' || arg.startsWith('--type=')) flags.type = readValue('--type');
    else if (arg === '--category' || arg.startsWith('--category='))
      flags.category = readValue('--category');
    else if (arg === '-d' || arg === '--description' || arg.startsWith('--description='))
      flags.description = readValue('--description');
    else if (arg === '--tags' || arg.startsWith('--tags=')) flags.tags = readValue('--tags');
    else if (arg === '--language' || arg.startsWith('--language='))
      flags.language = readValue('--language');
    else if (arg === '--platform' || arg.startsWith('--platform='))
      flags.platform = readValue('--platform');
    else if (arg === '--comment' || arg.startsWith('--comment='))
      flags.comment = readValue('--comment');
    else if (arg === '--server' || arg === '--url' || arg.startsWith('--server=') || arg.startsWith('--url='))
      flags.serverUrl = readValue('--server');
    else if (arg === '--token' || arg.startsWith('--token=')) flags.token = readValue('--token');
    else if (arg === '--data-file' || arg.startsWith('--data-file='))
      flags.dataFile = readValue('--data-file');
    else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  return { flags, positional };
}

function readPipedStdin() {
  if (process.stdin.isTTY) return Promise.resolve('');
  return new Promise((resolve) => {
    let data = '';
    const timer = setTimeout(() => {
      resolve(stripAnsi(data));
    }, 500);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      clearTimeout(timer);
      if (data.length < 32000) data += chunk;
    });
    process.stdin.on('end', () => {
      clearTimeout(timer);
      resolve(stripAnsi(data));
    });
    process.stdin.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });
    process.stdin.resume();
  });
}

function printOutputPreview(output) {
  if (!output) return;
  const lines = output.split('\n');
  const preview = lines.slice(0, 8);
  console.log(`${c.dim}┌─ Captured Output (${lines.length} line${lines.length === 1 ? '' : 's'}) ─────────────────${c.reset}`);
  for (const line of preview) {
    console.log(`${c.dim}│${c.reset} ${line}`);
  }
  if (lines.length > 8) {
    console.log(`${c.dim}│ ... (${lines.length - 8} more line${lines.length - 8 === 1 ? '' : 's'})${c.reset}`);
  }
  console.log(`${c.dim}└───────────────────────────────────────────────────${c.reset}`);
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

async function handleRunSubcommand(argv) {
  const dashIdx = argv.indexOf('--');
  const cmdParts = dashIdx !== -1 ? argv.slice(dashIdx + 1) : argv;
  const command = cmdParts.join(' ').trim();
  if (!command) {
    console.error(`${c.red}Error:${c.reset} Please provide a command to run, e.g. ${c.cyan}devvault run -- git status${c.reset}`);
    process.exit(1);
  }

  const record = await runAndCaptureCommand(command, { streamOutput: true, saveState: true });
  console.error(
    `\n${c.dim}[DevVault recorded command (${record.executionDuration}, exit ${record.exitCode}). Run \`devvault capture\` to save it.]${c.reset}`
  );
  process.exit(record.exitCode);
}

async function handleCaptureSubcommand(flags) {
  const pipedOutput = await readPipedStdin();
  const detected = flags.cmd ? null : detectPreviousCommand();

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

  let durationMs = detected?.durationMs;
  let terminalMeta = buildTerminalMetadata({
    user: detected?.simulatedUser,
    host: detected?.simulatedHost,
    cwd: detected?.simulatedCwd || process.cwd(),
    durationMs,
  });

  if (!expectedOutput && command && !flags.rerun) {
    const tmuxCaptured = captureTmuxOutput(command);
    if (tmuxCaptured) {
      expectedOutput = tmuxCaptured;
      outputSource = 'tmux';
    }
  }

  const io = flags.yes ? null : createInteractivePromptIO();

  try {
    console.log(`\n${c.bold}${c.cyan}⚡ DevVault Command Capture${c.reset}`);

    if (!command) {
      if (!io) {
        console.error(
          `${c.red}Error:${c.reset} Could not auto-detect the previously ran command. Pass ${c.cyan}--cmd "<command>"${c.reset}.`
        );
        process.exit(1);
      }
      console.log(`${c.yellow}Could not auto-detect a previous command from shell history.${c.reset}`);
      while (!command) {
        command = (await askLine(io.rl, `${c.bold}Command * (required):${c.reset} `)).trim();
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
      console.log(`${c.dim}Detected previous command (${sourceLabel}):${c.reset}`);
      console.log(`  ${c.green}$ ${command}${c.reset}\n`);
    }

    // Re-run automatically if --rerun requested
    if (flags.rerun && !expectedOutput) {
      console.log(`${c.cyan}Re-running command to capture output...${c.reset}\n`);
      const runRes = await runAndCaptureCommand(command, { streamOutput: true, saveState: false });
      expectedOutput = runRes.output;
      outputSource = `re-run (exit ${runRes.exitCode}, ${runRes.executionDuration})`;
      terminalMeta = buildTerminalMetadata({
        cwd: process.cwd(),
        durationMs: runRes.durationMs,
      });
      console.log('');
    }

    // Confirm or edit command interactively
    if (io) {
      const editedCmd = (
        await askLine(io.rl, `${c.bold}Command${c.reset} ${c.dim}(Enter to keep, or type replacement)${c.reset}: `)
      ).trim();
      if (editedCmd && editedCmd !== command) {
        command = editedCmd;
      }

      // Handle output capture / confirmation interactively if --output wasn't passed
      if (flags.output === undefined) {
        if (expectedOutput) {
          console.log('');
          printOutputPreview(expectedOutput);
          const ans = (
            await askLine(
              io.rl,
              `${c.bold}Use captured output (${outputSource})?${c.reset} [Y/r(e-run)/p(aste)/c(lear)] (Y): `
            )
          )
            .trim()
            .toLowerCase();

          if (ans === 'r' || ans === 'rerun') {
            console.log('');
            const runRes = await runAndCaptureCommand(command, { streamOutput: true, saveState: false });
            expectedOutput = runRes.output;
            terminalMeta = buildTerminalMetadata({
              cwd: process.cwd(),
              durationMs: runRes.durationMs,
            });
            console.log('');
          } else if (ans === 'p' || ans === 'paste') {
            expectedOutput = await askMultiline(
              io.rl,
              `${c.dim}Paste/type output below. Enter a single "." on its own line to finish:${c.reset}`
            );
          } else if (ans === 'c' || ans === 'clear' || ans === 'n') {
            expectedOutput = '';
          }
        } else if (!flags.noRerun) {
          console.log(`${c.yellow}No output was captured automatically for this command.${c.reset}`);
          console.log(`  ${c.cyan}[1]${c.reset} Re-run command now and capture stdout/stderr & timing`);
          console.log(`  ${c.cyan}[2]${c.reset} Paste / type output manually`);
          console.log(`  ${c.cyan}[3]${c.reset} Read output from clipboard`);
          console.log(`  ${c.cyan}[4]${c.reset} Skip (leave output empty)`);
          const choice = (await askLine(io.rl, `${c.bold}Choose [1-4]${c.reset} (4): `)).trim();

          if (choice === '1' || choice.toLowerCase() === 'r') {
            console.log('');
            const runRes = await runAndCaptureCommand(command, { streamOutput: true, saveState: false });
            expectedOutput = runRes.output;
            terminalMeta = buildTerminalMetadata({
              cwd: process.cwd(),
              durationMs: runRes.durationMs,
            });
            console.log(`\n${c.green}✔ Captured ${expectedOutput ? `${expectedOutput.split('\n').length} line(s)` : 'empty output'} in ${runRes.executionDuration}${c.reset}`);
          } else if (choice === '2' || choice.toLowerCase() === 'p') {
            expectedOutput = await askMultiline(
              io.rl,
              `${c.dim}Paste/type output below. Enter a single "." on its own line to finish:${c.reset}`
            );
          } else if (choice === '3' || choice.toLowerCase() === 'c') {
            const clip = readSystemClipboard();
            if (clip) {
              expectedOutput = clip;
              printOutputPreview(expectedOutput);
            } else {
              console.log(`${c.yellow}Clipboard was empty or no clipboard utility was available.${c.reset}`);
            }
          }
        }
      }
    }

    const inferred = inferCommandMetadata(command);

    // Gather remaining DevVault metadata
    let title = flags.title ? flags.title.trim() : '';
    let type = flags.type ? normalizeChoice(flags.type, ['command', 'recipe', 'snippet'], inferred.type) : inferred.type;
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
      console.log(`\n${c.bold}Enter DevVault entry details:${c.reset}`);
      const suggestedTitle = suggestTitleFromCommand(command);
      while (!title) {
        const answer = (
          await askLine(io.rl, `${c.bold}Title *${c.reset} ${c.dim}[${suggestedTitle}]${c.reset}: `)
        ).trim();
        title = answer || suggestedTitle;
      }

      if (!flags.type) {
        const typeAns = await askLine(
          io.rl,
          `${c.bold}Type${c.reset} [command/recipe/snippet] ${c.dim}(${type})${c.reset}: `
        );
        if (typeAns.trim()) {
          type = normalizeChoice(typeAns, ['command', 'recipe', 'snippet'], type);
        }
      }

      if (!flags.category) {
        const catAns = (
          await askLine(io.rl, `${c.bold}Category${c.reset} ${c.dim}(${category})${c.reset}: `)
        ).trim();
        if (catAns) category = catAns;
      }

      if (flags.description === undefined) {
        description = (
          await askLine(io.rl, `${c.bold}Description${c.reset} ${c.dim}(optional)${c.reset}: `)
        ).trim();
      }

      if (flags.tags === undefined) {
        const defaultTagsStr = tags.join(', ');
        const tagsAns = await askLine(
          io.rl,
          `${c.bold}Tags${c.reset} ${c.dim}(comma-separated) [${defaultTagsStr}]${c.reset}: `
        );
        if (tagsAns.trim()) {
          tags = parseTagsInput(tagsAns, tags);
        }
      }

      if (!flags.language) {
        const langAns = (
          await askLine(io.rl, `${c.bold}Language / Shell${c.reset} ${c.dim}(${language})${c.reset}: `)
        ).trim();
        if (langAns) language = langAns.toLowerCase();
      }

      if (!flags.platform) {
        const platAns = await askLine(
          io.rl,
          `${c.bold}Platform${c.reset} [all/linux/macos/windows] ${c.dim}(${platform})${c.reset}: `
        );
        if (platAns.trim()) {
          platform = normalizeChoice(platAns, ['all', 'linux', 'macos', 'windows'], platform);
        }
      }

      if (flags.isPrivate === undefined) {
        const visAns = (
          await askLine(
            io.rl,
            `${c.bold}Visibility${c.reset} [public/private] ${c.dim}(${isPrivate ? 'private' : 'public'})${c.reset}: `
          )
        )
          .trim()
          .toLowerCase();
        if (visAns === 'private' || visAns === 'p' || visAns === 'yes') isPrivate = true;
        else if (visAns === 'public') isPrivate = false;
      }

      if (flags.starred === undefined) {
        const starAns = (await askLine(io.rl, `${c.bold}Star this entry?${c.reset} [y/N]: `))
          .trim()
          .toLowerCase();
        starred = starAns === 'y' || starAns === 'yes';
      }

      if (flags.comment === undefined && type !== 'snippet') {
        simulatedComment = (
          await askLine(
            io.rl,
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
      console.log(`\n${c.dim}───────────────────────────────────────────────────${c.reset}`);
      console.log(`${c.bold}Title:${c.reset}       ${snippet.title}`);
      console.log(`${c.bold}Type:${c.reset}        ${snippet.type.toUpperCase()} (${snippet.language} • ${snippet.platform})`);
      console.log(`${c.bold}Category:${c.reset}    ${snippet.category}`);
      console.log(`${c.bold}Tags:${c.reset}        ${snippet.tags.map((t) => `#${t}`).join(' ') || '(none)'}`);
      console.log(`${c.bold}Visibility:${c.reset}  ${snippet.isPrivate ? '🔒 Private' : '🌐 Public'}${snippet.starred ? ' • ★ Starred' : ''}`);
      console.log(`${c.bold}Command:${c.reset}     ${snippet.content}`);
      if (snippet.expectedOutput) {
        const lineCount = snippet.expectedOutput.split('\n').length;
        console.log(`${c.bold}Output:${c.reset}      ${lineCount} line${lineCount === 1 ? '' : 's'} captured${snippet.executionDuration ? ` (${snippet.executionDuration})` : ''}`);
      } else {
        console.log(`${c.bold}Output:${c.reset}      ${c.dim}(none)${c.reset}`);
      }
      console.log(`${c.dim}───────────────────────────────────────────────────${c.reset}`);

      const confirm = (await askLine(io.rl, `${c.bold}Save to DevVault?${c.reset} [Y/n]: `))
        .trim()
        .toLowerCase();
      if (confirm === 'n' || confirm === 'no') {
        console.log(`${c.yellow}Capture cancelled. Nothing was saved.${c.reset}`);
        return;
      }
    }

    let result = await saveCapturedCommandToDevVault(snippet, {
      serverUrl: flags.serverUrl,
      token: flags.token,
      dataFile: flags.dataFile,
      allowDuplicate: flags.allowDuplicate,
    });

    if (result.duplicate && io && !flags.allowDuplicate) {
      console.log(`\n${c.yellow}⚠ Duplicate detected:${c.reset} ${result.reason}`);
      const force = (await askLine(io.rl, `${c.bold}Add anyway?${c.reset} [y/N]: `)).trim().toLowerCase();
      if (force === 'y' || force === 'yes') {
        result = await saveCapturedCommandToDevVault(snippet, {
          serverUrl: flags.serverUrl,
          token: flags.token,
          dataFile: flags.dataFile,
          allowDuplicate: true,
        });
      }
    }

    if (result.duplicate) {
      console.log(`\n${c.yellow}⚠ Skipped duplicate:${c.reset} ${result.reason}`);
      console.log(`${c.dim}Pass --allow-duplicate to save it anyway.${c.reset}`);
      process.exitCode = 2;
      return;
    }

    if (result.saved) {
      const targetDesc =
        result.destination === 'api'
          ? `DevVault API (${result.serverUrl})`
          : `DevVault vault file (${result.dataFile})`;
      console.log(`\n${c.green}✔ Added "${result.snippet.title}" to ${targetDesc}${c.reset}`);
      console.log(`${c.dim}  ID: ${result.snippet.id}${c.reset}\n`);
    }
  } finally {
    io?.close();
  }
}

async function main() {
  const rawArgv = process.argv.slice(2);
  const firstArg = rawArgv[0];

  if (firstArg === 'run' || firstArg === 'exec') {
    await handleRunSubcommand(rawArgv.slice(1));
    return;
  }

  if (firstArg === 'init' || firstArg === 'shell-init') {
    const shellArg = rawArgv[1] || path.basename(process.env.SHELL || 'bash');
    process.stdout.write(generateShellInit(shellArg));
    return;
  }

  if (firstArg === 'help') {
    printHelp();
    return;
  }

  const { flags, positional } = parseArgs(rawArgv);

  if (flags.help) {
    printHelp();
    return;
  }

  if (flags.version) {
    console.log(getVersion());
    return;
  }

  const subcommand = positional[0];
  if (subcommand && !['capture', 'save', 'add', 'last'].includes(subcommand)) {
    console.error(`${c.red}Unknown command:${c.reset} ${subcommand}`);
    printHelp();
    process.exit(1);
  }

  await handleCaptureSubcommand(flags);
}

main().catch((err) => {
  console.error(`${c.red}Error:${c.reset} ${err.message}`);
  process.exit(1);
});
