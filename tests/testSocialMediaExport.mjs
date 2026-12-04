import assert from 'node:assert';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MEDIA_EXPORT_FORMATS,
  getMediaExportSpec,
  buildMediaExportFilename,
  parseSvgDimensions,
  encodeSvgDataUrl,
} from '../src/utils/socialMediaExporter.ts';
import { generateSvgTerminalCard } from '../src/utils/terminalCardFormatter.ts';
import {
  formatMarkdownCodeCard,
  generateSvgCodeCard,
} from '../src/utils/codeSnippetCardFormatter.ts';
import {
  buildLinkedInCodeShareUrl,
  buildLinkedInTerminalShareUrl,
  buildTwitterCodeShareUrl,
  buildTwitterTerminalShareUrl,
} from '../src/utils/socialShareFormatter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing Social Media & Emulation Export Formats (PNG, JPEG, WEBP, WEBM)...\n');

// Test 1: Only PNG, JPEG, WEBP, WEBM download formats are offered
{
  const formatKeys = MEDIA_EXPORT_FORMATS.map((f) => f.format);
  assert.deepStrictEqual(
    formatKeys,
    ['png', 'jpeg', 'webp', 'webm'],
    'Export formats must strictly be PNG, JPEG, WEBP, and WEBM'
  );

  assert.strictEqual(getMediaExportSpec('png').mimeType, 'image/png');
  assert.strictEqual(getMediaExportSpec('jpeg').mimeType, 'image/jpeg');
  assert.strictEqual(getMediaExportSpec('jpeg').extension, 'jpg');
  assert.strictEqual(getMediaExportSpec('webp').mimeType, 'image/webp');
  assert.strictEqual(getMediaExportSpec('webm').mimeType, 'video/webm');
  console.log('✔ Test 1 Passed: Export format specs cover PNG, JPEG, WEBP, and WEBM accurately.');
}

// Test 2: Filename generation and sanitization
{
  assert.strictEqual(buildMediaExportFilename('Docker System Prune!', 'png'), 'docker-system-prune.png');
  assert.strictEqual(buildMediaExportFilename('useDebounce.ts', 'jpeg'), 'usedebounce.jpg');
  assert.strictEqual(buildMediaExportFilename('k8s-deploy', 'webp'), 'k8s-deploy.webp');
  assert.strictEqual(buildMediaExportFilename('seed-git-undo', 'webm'), 'seed-git-undo.webm');
  console.log('✔ Test 2 Passed: buildMediaExportFilename normalizes titles and strips old extensions.');
}

// Test 3: SVG dimensions parsing and UTF-8 Base64 encoding (emojis/checkmarks safe)
{
  const termSvg = generateSvgTerminalCard({
    username: 'ethan',
    hostname: 'devvault',
    cwd: '~',
    command: 'docker ps',
    output: '✔ 2 containers running ⚡',
    comment: 'Inspect active containers',
  });
  const termDims = parseSvgDimensions(termSvg);
  assert.strictEqual(termDims.width, 720, 'Terminal SVG card width should parse as 720');
  assert.ok(termDims.height >= 260, 'Terminal SVG card height should parse cleanly');

  const encoded = encodeSvgDataUrl(termSvg);
  assert.ok(encoded.startsWith('data:image/svg+xml;base64,'), 'SVG data URL must be base64-encoded');
  const decoded = Buffer.from(encoded.replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');
  assert.ok(decoded.includes('✔ 2 containers running ⚡'), 'Base64 encoding must preserve UTF-8 symbols cleanly');

  const codeSvg = generateSvgCodeCard({
    title: 'Hello World',
    code: 'console.log("hi");',
    language: 'javascript',
  });
  const codeDims = parseSvgDimensions(codeSvg);
  assert.ok(codeDims.width > 0 && codeDims.height > 0, 'Code SVG card dimensions must parse positively');
  console.log('✔ Test 3 Passed: SVG dimension parsing and UTF-8 Base64 encoding verified.');
}

// Test 4: Modals wire up PNG, JPEG, WEBP, WEBM export without SVG file downloads
{
  const terminalModal = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'TerminalEmulatorModal.tsx'),
    'utf8'
  );
  const codeModal = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'CodeSnippetCardModal.tsx'),
    'utf8'
  );

  for (const [name, content] of [
    ['TerminalEmulatorModal.tsx', terminalModal],
    ['CodeSnippetCardModal.tsx', codeModal],
  ]) {
    assert.ok(content.includes('MEDIA_EXPORT_FORMATS'), `${name} must render MEDIA_EXPORT_FORMATS`);
    assert.ok(content.includes('exportSvgAsRasterDownload'), `${name} must use exportSvgAsRasterDownload`);
    assert.ok(
      !content.includes('image/svg+xml') && !content.includes(".download = ") && !content.includes("'.svg'"),
      `${name} must not directly download raw .svg files`
    );
  }

  assert.ok(
    terminalModal.includes('exportTerminalWebmDownload'),
    'TerminalEmulatorModal.tsx must support animated WEBM video export'
  );
  assert.ok(
    codeModal.includes('exportSvgAsWebmDownload'),
    'CodeSnippetCardModal.tsx must support WEBM video export'
  );
  console.log('✔ Test 4 Passed: TerminalEmulatorModal & CodeSnippetCardModal export only PNG/JPEG/WEBP/WEBM.');
}

// Test 5: Social sharing URLs & formatting (X/Twitter and LinkedIn)
{
  const xCodeUrl = buildTwitterCodeShareUrl({
    title: 'FastAPI Health Check',
    filename: 'health.py',
    language: 'python',
    description: 'Liveness probe endpoint',
    code: '@app.get("/health")\ndef health():\n    return {"status": "ok"}\n' + 'x'.repeat(300),
  });
  const xParsed = new URL(xCodeUrl);
  assert.strictEqual(xParsed.origin + xParsed.pathname, 'https://x.com/intent/tweet');
  const xText = xParsed.searchParams.get('text') || '';
  const xHashtags = xParsed.searchParams.get('hashtags') || '';
  assert.ok(!xText.includes('```'), 'X/Twitter share text must not contain literal Markdown ``` fences');
  assert.ok(xHashtags.includes('DevVault'), 'X/Twitter share URL must use hashtags query param');
  const tagLength = xHashtags.split(',').reduce((sum, t) => sum + t.length + 2, 0);
  assert.ok(xText.length + tagLength <= 280, `X/Twitter tweet must fit within 280 chars (got ${xText.length + tagLength})`);

  const liCodeUrl = buildLinkedInCodeShareUrl({
    title: 'FastAPI Health Check',
    filename: 'health.py',
    language: 'python',
    code: '@app.get("/health")\ndef health():\n    return {"status": "ok"}',
  });
  const liParsed = new URL(liCodeUrl);
  assert.strictEqual(liParsed.origin + liParsed.pathname, 'https://www.linkedin.com/feed/');
  assert.strictEqual(liParsed.searchParams.get('shareActive'), 'true', 'LinkedIn share URL must set shareActive=true');
  assert.ok(liParsed.searchParams.get('text')?.includes('FastAPI Health Check'), 'LinkedIn share URL must include formatted snippet text');

  const xTermUrl = buildTwitterTerminalShareUrl({
    title: 'Docker Logs',
    prompt: '$',
    command: 'docker logs -f api',
    output: '',
  });
  const xTermText = new URL(xTermUrl).searchParams.get('text') || '';
  assert.ok(!xTermText.endsWith('...'), 'Empty terminal output must not append trailing ellipsis');

  const liTermUrl = buildLinkedInTerminalShareUrl({
    title: 'Docker Logs',
    prompt: '$',
    command: 'docker logs -f api',
    output: 'Listening on :8080',
  });
  assert.ok(new URL(liTermUrl).searchParams.get('text')?.includes('Listening on :8080'), 'LinkedIn terminal share must include output');

  const mdWithNestedTicks = formatMarkdownCodeCard({
    title: 'Markdown Example',
    code: '```ts\nconst a = 1;\n```',
    language: 'markdown',
    filename: 'example.md',
  });
  assert.ok(mdWithNestedTicks.includes('````markdown'), 'Markdown formatter must use 4-backtick fence when code contains ```');

  console.log('✔ Test 5 Passed: Social sharing URLs, params, and code formatting verified.');
}

console.log('\nAll Social Media & Emulation Export tests passed successfully!');
