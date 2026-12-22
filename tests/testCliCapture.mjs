import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startApiServer, stopApiServer } from '../server/apiServer.mjs';
import {
  buildTerminalMetadata,
  createInteractivePromptIO,
  detectPreviousCommand,
  extractOutputFromTmuxLines,
  findLastUserCommand,
  formatDuration,
  generateShellInit,
  getCliIntegrationStatus,
  inferCommandMetadata,
  installShellIntegration,
  isCaptureSelfCommand,
  parseBashHistory,
  parseFishHistory,
  parsePowerShellHistory,
  parseZshHistory,
  runCaptureFlow,
  saveLastRunRecord,
  stripAnsi,
  unwrapRunnerCommand,
} from '../scripts/captureLib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');
const BIN_PATH = path.join(ROOT_DIR, 'bin', 'devvault.mjs');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'devvault-cli-test-'));
}

async function runTests() {
  console.log('Testing DevVault CLI Command & Output Capture...\n');

  // 1. ANSI stripping & duration formatting
  const rawAnsi = '\x1b[32m✔ Build succeeded\x1b[0m\r\nDownloading 50%\rDownloading 100%\n\n';
  assert.strictEqual(
    stripAnsi(rawAnsi),
    '✔ Build succeeded\nDownloading 100%',
    'stripAnsi should remove ANSI escape codes, normalize CR progress overwrites, and trim trailing blank lines'
  );
  assert.strictEqual(formatDuration(45), '45ms');
  assert.strictEqual(formatDuration(1420), '1.42s');
  console.log('✔ Test 1 Passed: ANSI stripping and duration formatting');

  // 2. Shell history parsers & self-command filtering
  const bashHist = parseBashHistory('#1700000100\ngit status -s\n#1700000200\ndevvault capture\n');
  assert.deepStrictEqual(bashHist, ['git status -s', 'devvault capture']);
  assert.strictEqual(findLastUserCommand(bashHist), 'git status -s');

  const zshHist = parseZshHistory(
    ': 1700000100:0;docker compose \\\nps -a\n: 1700000200:0;dv capture\n'
  );
  assert.deepStrictEqual(zshHist, ['docker compose \nps -a', 'dv capture']);
  assert.strictEqual(findLastUserCommand(zshHist), 'docker compose \nps -a');

  const fishHist = parseFishHistory(
    '- cmd: kubectl get pods -A\n  when: 1700000100\n- cmd: npm run capture\n  when: 1700000200\n'
  );
  assert.deepStrictEqual(fishHist, ['kubectl get pods -A', 'npm run capture']);
  assert.strictEqual(findLastUserCommand(fishHist), 'kubectl get pods -A');

  const pwshHist = parsePowerShellHistory('Get-ChildItem `\n-Force\ndevvault save\n');
  assert.deepStrictEqual(pwshHist, ['Get-ChildItem \n-Force', 'devvault save']);
  assert.strictEqual(findLastUserCommand(pwshHist), 'Get-ChildItem \n-Force');

  assert.strictEqual(isCaptureSelfCommand('devvault capture --title foo'), true);
  assert.strictEqual(isCaptureSelfCommand('dv'), true);
  assert.strictEqual(isCaptureSelfCommand('git log --oneline -5'), false);
  assert.strictEqual(unwrapRunnerCommand('devvault run -- docker ps -a'), 'docker ps -a');
  assert.strictEqual(unwrapRunnerCommand('dvr git diff --stat'), 'git diff --stat');
  console.log('✔ Test 2 Passed: Bash/Zsh/Fish/PowerShell history parsers and self-command filtering');

  // 3. Tmux pane output extraction
  const tmuxLines = [
    'ethan@devvault:~/repo $ ls -la',
    'README.md',
    'ethan@devvault:~/repo $ git status -sb',
    '\x1b[32m## main...origin/main\x1b[0m',
    ' M package.json',
    'ethan@devvault:~/repo $ devvault capture',
    '⚡ DevVault Command Capture',
  ];
  assert.strictEqual(
    extractOutputFromTmuxLines(tmuxLines, 'git status -sb'),
    '## main...origin/main\n M package.json',
    'extractOutputFromTmuxLines should extract exact output between command and next prompt'
  );
  console.log('✔ Test 3 Passed: Tmux pane scrollback output extraction');

  // 4. Metadata inference & terminal metadata
  const gitMeta = inferCommandMetadata('git log --oneline -5', { shell: '/bin/zsh' });
  assert.strictEqual(gitMeta.category, 'Git');
  assert.strictEqual(gitMeta.type, 'command');
  assert.strictEqual(gitMeta.language, 'zsh');
  assert.ok(gitMeta.tags.includes('git') && gitMeta.tags.includes('log'));

  const recipeMeta = inferCommandMetadata('docker compose down && docker compose up -d', {
    shell: '/bin/bash',
  });
  assert.strictEqual(recipeMeta.category, 'Docker');
  assert.strictEqual(recipeMeta.type, 'recipe');

  const termMeta = buildTerminalMetadata({
    user: 'ethan',
    host: 'workstation',
    cwd: path.join(os.homedir(), 'projects', 'app'),
    durationMs: 250,
  });
  assert.strictEqual(termMeta.simulatedPrompt, 'ethan@workstation:~/projects/app $');
  assert.strictEqual(termMeta.executionDuration, '250ms');
  console.log('✔ Test 4 Passed: Smart metadata inference & terminal prompt builder');

  // 5. Shell init script generation
  for (const sh of ['bash', 'zsh', 'fish', 'pwsh']) {
    const initScript = generateShellInit(sh);
    assert.ok(initScript.includes('dvr'), `${sh} init script must define dvr helper`);
  }
  console.log('✔ Test 5 Passed: Shell integration generators for bash, zsh, fish, and pwsh');

  // 6. Real CLI `devvault run` + `detectPreviousCommand` + interactive prompt flow -> live API Server
  const tmpDir = makeTempDir();
  const stateDir = path.join(tmpDir, 'state');
  const histFile = path.join(tmpDir, '.bash_history');
  const dataFile = path.join(tmpDir, 'devvault-data.json');
  fs.writeFileSync(
    dataFile,
    JSON.stringify([{ id: 'initial-entry', title: 'Initial Entry', content: 'true', type: 'command' }]),
    'utf8'
  );
  fs.writeFileSync(histFile, 'echo old-history-cmd\n', 'utf8');

  const testEnv = {
    ...process.env,
    DEVVAULT_STATE_DIR: stateDir,
    HISTFILE: histFile,
    SHELL: '/bin/bash',
  };

  try {
    // 6a. Execute `devvault run -- echo "captured-via-runner"`
    const runOut = execFileSync(
      process.execPath,
      [BIN_PATH, 'run', '--', 'echo', 'captured-via-runner'],
      { env: testEnv, encoding: 'utf8' }
    );
    assert.ok(runOut.includes('captured-via-runner'));

    const detected = detectPreviousCommand({ env: testEnv, homeDir: tmpDir });
    assert.ok(detected, 'Should detect previous command from last-run.json');
    assert.strictEqual(detected.source, 'last-run');
    assert.strictEqual(detected.command, 'echo captured-via-runner');
    assert.strictEqual(detected.output, 'captured-via-runner');

    // 6b. Start embedded API server with onSnippetsChanged listener
    let liveSyncReceived = null;
    const testPort = 51529;
    await startApiServer({
      port: testPort,
      silent: true,
      allowWrite: true,
      apiKey: 'cli-test-token',
      dataFile,
      onSnippetsChanged: (updated) => {
        liveSyncReceived = updated;
      },
    });

    // 6c. Drive full interactive prompt flow via PassThrough streams
    const inputStream = new PassThrough();
    const outputStream = new PassThrough();
    const io = createInteractivePromptIO({ input: inputStream, output: outputStream });
    const logs = [];

    const answers = [
      '', // Keep detected command
      'y', // Use captured output
      'Echo captured test message', // Title (required)
      'command', // Type
      'Testing', // Category
      'Verifies CLI run + capture flow', // Description
      'cli, echo, test', // Tags
      'bash', // Language
      'linux', // Platform
      'public', // Visibility
      'y', // Starred
      'Verify CLI output capture', // Terminal comment
      'y', // Confirm save
    ];

    const flowPromise = runCaptureFlow({
      flags: {
        serverUrl: `http://localhost:${testPort}`,
        token: 'cli-test-token',
      },
      io,
      env: testEnv,
      cwd: tmpDir,
      homeDir: tmpDir,
      log: (msg) => logs.push(msg),
      errorLog: (msg) => logs.push(msg),
    });

    for (const line of answers) {
      await new Promise((r) => setTimeout(r, 15));
      inputStream.write(`${line}\n`);
    }

    const flowResult = await flowPromise;
    io.close();

    assert.strictEqual(flowResult.exitCode, 0);
    assert.strictEqual(flowResult.saved, true);
    assert.strictEqual(flowResult.result.destination, 'api');
    assert.strictEqual(flowResult.result.snippet.title, 'Echo captured test message');
    assert.strictEqual(flowResult.result.snippet.content, 'echo captured-via-runner');
    assert.strictEqual(flowResult.result.snippet.expectedOutput, 'captured-via-runner');
    assert.strictEqual(flowResult.result.snippet.category, 'Testing');
    assert.deepStrictEqual(flowResult.result.snippet.tags, ['cli', 'echo', 'test']);
    assert.strictEqual(flowResult.result.snippet.platform, 'linux');
    assert.strictEqual(flowResult.result.snippet.starred, true);
    assert.strictEqual(flowResult.result.snippet.simulatedComment, 'Verify CLI output capture');
    assert.ok(
      Array.isArray(liveSyncReceived) &&
        liveSyncReceived.some((s) => s.title === 'Echo captured test message'),
      'API server must notify onSnippetsChanged'
    );
    console.log('✔ Test 6 Passed: Interactive CLI prompt flow captured command + output and synced via live API server');

    await stopApiServer();

    // 7. Interactive re-run capture from history when no last-run output exists -> file fallback
    const freshStateDir = path.join(tmpDir, 'state-rerun');
    const rerunHist = path.join(tmpDir, '.bash_history_rerun');
    fs.writeFileSync(rerunHist, 'node -e "console.log(40 + 2)"\ndevvault capture\n', 'utf8');
    const rerunEnv = {
      ...process.env,
      DEVVAULT_STATE_DIR: freshStateDir,
      HISTFILE: rerunHist,
      SHELL: '/bin/bash',
    };

    const rerunInput = new PassThrough();
    const rerunOutput = new PassThrough();
    const rerunIo = createInteractivePromptIO({ input: rerunInput, output: rerunOutput });

    const rerunAnswers = [
      '', // Keep detected command
      '1', // Choose [1] Re-run command now and capture stdout/stderr & timing
      'Compute 40 + 2 in Node', // Title
      '', // Type default
      '', // Category default (Node.js)
      '', // Description empty
      '', // Tags default
      '', // Language default
      '', // Platform default
      'private', // Visibility private
      'n', // Not starred
      '', // No comment
      'y', // Confirm save
    ];

    const rerunPromise = runCaptureFlow({
      flags: {
        dataFile,
      },
      io: rerunIo,
      env: rerunEnv,
      cwd: tmpDir,
      homeDir: tmpDir,
      log: () => {},
      errorLog: () => {},
    });

    for (const line of rerunAnswers) {
      await new Promise((r) => setTimeout(r, 20));
      rerunInput.write(`${line}\n`);
    }

    const rerunRes = await rerunPromise;
    rerunIo.close();

    assert.strictEqual(rerunRes.saved, true);
    assert.strictEqual(rerunRes.result.destination, 'file');
    assert.strictEqual(rerunRes.result.snippet.expectedOutput, '42');
    assert.strictEqual(rerunRes.result.snippet.isPrivate, true);
    assert.strictEqual(rerunRes.result.snippet.category, 'Node.js');
    assert.ok(rerunRes.result.snippet.executionDuration, 'Re-run should populate executionDuration');
    console.log('✔ Test 7 Passed: History-only detection + interactive re-run capture + direct file fallback');

    // 8. Subprocess piped stdin + duplicate detection
    const pipeProc = spawnSync(
      process.execPath,
      [
        BIN_PATH,
        'capture',
        '--cmd',
        'git status --short',
        '--title',
        'Check git working tree',
        '--category',
        'Git',
        '--tags',
        'git,status',
        '--yes',
        '--data-file',
        dataFile,
      ],
      {
        input: 'M  README.md\n',
        encoding: 'utf8',
        env: rerunEnv,
      }
    );
    assert.strictEqual(pipeProc.status, 0, `Piped CLI invocation failed: ${pipeProc.stderr}`);

    const savedOnDisk = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    assert.strictEqual(savedOnDisk.length, 4, 'dataFile should now contain initial entry + 3 captured commands');
    assert.strictEqual(savedOnDisk[0].content, 'git status --short');
    assert.strictEqual(savedOnDisk[0].expectedOutput, 'M  README.md');

    // Duplicate attempt should exit with code 2 and not add a duplicate
    const dupProc = spawnSync(
      process.execPath,
      [
        BIN_PATH,
        'capture',
        '--cmd',
        'git status --short',
        '--title',
        'Duplicate git status',
        '--yes',
        '--data-file',
        dataFile,
      ],
      {
        input: '',
        encoding: 'utf8',
        env: rerunEnv,
      }
    );
    assert.strictEqual(dupProc.status, 2, 'Duplicate command capture should exit with code 2');
    const afterDup = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    assert.strictEqual(afterDup.length, 4, 'Duplicate should not be added');

    // Stale last-run.json should yield to newer history file
    const staleDir = path.join(tmpDir, 'state-stale');
    saveLastRunRecord(
      {
        command: 'echo stale-cmd',
        output: 'stale-cmd',
        timestamp: Date.now() - 60000,
      },
      { env: { ...process.env, DEVVAULT_STATE_DIR: staleDir } }
    );
    const newerHist = path.join(tmpDir, '.bash_history_newer');
    fs.writeFileSync(newerHist, 'echo newer-cmd\n', 'utf8');
    const detectedNewer = detectPreviousCommand({
      env: { ...process.env, DEVVAULT_STATE_DIR: staleDir, HISTFILE: newerHist },
      homeDir: tmpDir,
    });
    assert.strictEqual(detectedNewer.command, 'echo newer-cmd');

    console.log('✔ Test 8 Passed: Subprocess piped capture, duplicate protection, and history recency priority');

    // 9. CLI shell setup, idempotent update, status, and uninstall
    const fakeHome = path.join(tmpDir, 'fake-home');
    fs.mkdirSync(fakeHome, { recursive: true });
    const fakeBashrc = path.join(fakeHome, '.bashrc');
    fs.writeFileSync(fakeBashrc, '# existing user bashrc\nexport FOO=bar\n', 'utf8');

    const installRes = installShellIntegration({
      shell: 'bash',
      homeDir: fakeHome,
      env: { ...process.env, SHELL: '/bin/bash', PATH: '' },
    });
    assert.strictEqual(installRes.action, 'installed');
    assert.strictEqual(installRes.shell, 'bash');
    assert.strictEqual(installRes.rcPath, fakeBashrc);

    const afterInstall = fs.readFileSync(fakeBashrc, 'utf8');
    assert.ok(afterInstall.includes('export FOO=bar'), 'Existing rc content should be preserved');
    assert.ok(afterInstall.includes('# >>> DevVault CLI >>>'), 'Managed block start marker should exist');
    assert.ok(afterInstall.includes('init bash'), 'Managed block should initialize bash');

    const updateRes = installShellIntegration({
      shell: 'bash',
      homeDir: fakeHome,
      env: { ...process.env, SHELL: '/bin/bash', PATH: '' },
    });
    assert.strictEqual(updateRes.action, 'updated');
    assert.strictEqual(updateRes.changed, false, 'Re-running setup should be idempotent');

    const statusInstalled = getCliIntegrationStatus({
      shell: 'bash',
      homeDir: fakeHome,
      env: { ...process.env, SHELL: '/bin/bash', PATH: '', DEVVAULT_STATE_DIR: staleDir },
    });
    assert.strictEqual(statusInstalled.shellHookInstalled, true);
    assert.strictEqual(statusInstalled.lastRunExists, true);

    const uninstallRes = installShellIntegration({
      shell: 'bash',
      homeDir: fakeHome,
      uninstall: true,
    });
    assert.strictEqual(uninstallRes.action, 'removed');
    const afterUninstall = fs.readFileSync(fakeBashrc, 'utf8');
    assert.ok(afterUninstall.includes('export FOO=bar'), 'Existing rc content should remain after uninstall');
    assert.ok(!afterUninstall.includes('# >>> DevVault CLI >>>'), 'Managed block should be removed');

    const statusProc = spawnSync(process.execPath, [BIN_PATH, 'status'], {
      encoding: 'utf8',
      env: { ...process.env, HOME: fakeHome, SHELL: '/bin/bash' },
    });
    assert.strictEqual(statusProc.status, 0, 'devvault status should exit 0');
    assert.ok(statusProc.stdout.includes('DevVault CLI Status'), 'status output should render summary');

    console.log('✔ Test 9 Passed: CLI shell setup, idempotency, status, and uninstall');
    console.log('\nAll CLI capture tests passed successfully!');
  } finally {
    await stopApiServer().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('CLI capture tests failed:', err);
  process.exit(1);
});
