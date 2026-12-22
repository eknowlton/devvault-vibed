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
  generateShellInit,
  getCliIntegrationStatus,
  installShellIntegration,
  runAndCaptureCommand,
  runCaptureFlow,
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
  devvault setup [options]           Install shell integration (bash/zsh/fish/pwsh) into rc file
  devvault status                    Check CLI PATH, shell hook, and capture state status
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

  if (firstArg === 'setup' || firstArg === 'install') {
    const setupArgs = rawArgv.slice(1);
    const readFlagVal = (name) => {
      const idx = setupArgs.findIndex((a) => a === name || a.startsWith(`${name}=`));
      if (idx === -1) return undefined;
      const arg = setupArgs[idx];
      if (arg.includes('=')) return arg.slice(arg.indexOf('=') + 1);
      return setupArgs[idx + 1];
    };
    const shellArg =
      readFlagVal('--shell') ||
      setupArgs.find((a) => !a.startsWith('-'));
    const rcPath = readFlagVal('--rc');
    const uninstall = setupArgs.includes('--uninstall') || setupArgs.includes('--remove');
    const dryRun = setupArgs.includes('--dry-run');

    const res = installShellIntegration({
      shell: shellArg,
      rcPath,
      binPath: __filename,
      uninstall,
      dryRun,
    });

    if (uninstall) {
      if (res.action === 'removed') {
        console.log(`${c.green}✔ Removed DevVault CLI integration${c.reset} from ${c.cyan}${res.rcPath}${c.reset}${dryRun ? ' (dry run)' : ''}`);
      } else {
        console.log(`${c.dim}No DevVault CLI integration block found in ${res.rcPath}.${c.reset}`);
      }
      return;
    }

    const verb = res.action === 'updated' ? 'Updated' : 'Installed';
    console.log(`${c.green}✔ ${verb} DevVault CLI integration (${res.shell})${c.reset} in ${c.cyan}${res.rcPath}${c.reset}${dryRun ? ' (dry run)' : ''}`);
    if (dryRun && res.block) {
      console.log(`\n${c.dim}${res.block}${c.reset}\n`);
    } else {
      const reloadCmd =
        res.shell === 'fish'
          ? `source ${res.rcPath}`
          : res.shell === 'pwsh'
            ? `. $PROFILE`
            : `source ${res.rcPath}`;
      console.log(`${c.dim}Restart your terminal or run:${c.reset} ${c.cyan}${reloadCmd}${c.reset}`);
      console.log(`${c.dim}Available commands after reload: devvault, dv, dvr, dv-capture${c.reset}`);
    }
    return;
  }

  if (firstArg === 'status' || firstArg === 'doctor') {
    const status = getCliIntegrationStatus();
    console.log(`\n${c.bold}${c.cyan}⚡ DevVault CLI Status${c.reset}`);
    console.log(`  Shell:        ${status.shell} (${status.rcPath})`);
    console.log(`  Shell Hook:   ${status.shellHookInstalled ? `${c.green}✔ Installed${c.reset}` : `${c.yellow}✘ Not installed${c.reset} (run \`devvault setup\`)`}`);
    console.log(`  Global PATH:  ${status.inPath ? `${c.green}✔ Linked${c.reset}` : `${c.dim}Not in PATH (optional: run \`npm link\`)${c.reset}`}`);
    console.log(`  State Dir:    ${status.stateDir}`);
    console.log(`  Last Run:     ${status.lastRunExists ? `${c.green}✔ Recorded${c.reset}` : `${c.dim}None yet${c.reset}`}`);
    console.log(`  Last Command: ${status.lastCommandExists ? `${c.green}✔ Recorded${c.reset}` : `${c.dim}None yet${c.reset}`}\n`);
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

  const pipedOutput = await readPipedStdin();
  const outcome = await runCaptureFlow({
    flags,
    pipedOutput,
    colors: c,
  });

  if (outcome.exitCode && outcome.exitCode !== 0) {
    process.exitCode = outcome.exitCode;
  }
}

main().catch((err) => {
  console.error(`${c.red}Error:${c.reset} ${err.message}`);
  process.exit(1);
});
