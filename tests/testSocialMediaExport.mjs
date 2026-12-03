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
import { generateSvgCodeCard } from '../src/utils/codeSnippetCardFormatter.ts';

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

console.log('\nAll Social Media & Emulation Export tests passed successfully!');
