import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing GitHub Actions Multiplatform Release & Electron Builder Configuration...\n');

// 1. Validate .github/workflows/release.yml
const workflowPath = path.join(rootDir, '.github', 'workflows', 'release.yml');
assert.ok(fs.existsSync(workflowPath), '.github/workflows/release.yml must exist');
const workflowContent = fs.readFileSync(workflowPath, 'utf8');

// Check triggers
assert.ok(
  workflowContent.includes("tags:\n      - 'v*'") || workflowContent.includes("tags:\n      - \"v*\"") || workflowContent.includes("tags: ['v*']"),
  'release.yml must trigger on v* tags'
);
assert.ok(
  workflowContent.includes('workflow_dispatch:'),
  'release.yml must support manual workflow_dispatch'
);

// Check permissions
assert.ok(
  workflowContent.includes('contents: write'),
  'release.yml must have write permissions for releases'
);

// Check Test job
assert.ok(
  workflowContent.includes('npm run typecheck') && workflowContent.includes('npm test'),
  'release.yml test stage must run typecheck and test suites'
);

// Check Build matrix targets Windows and Linux only
assert.ok(
  workflowContent.includes('windows-latest') && workflowContent.includes('npm run build:win'),
  'release.yml must include Windows build job with npm run build:win'
);
assert.ok(
  workflowContent.includes('ubuntu-latest') && workflowContent.includes('npm run build:linux'),
  'release.yml must include Linux build job with npm run build:linux'
);
assert.ok(
  !workflowContent.includes('macos-latest'),
  'release.yml must not include macos-latest in release matrix'
);

// Check Node.js version consistency
const nodeMatches = workflowContent.match(/node-version:\s*(\d+)/g);
assert.ok(nodeMatches && nodeMatches.length >= 2, 'release.yml must specify node-version in test and build jobs');
const versions = nodeMatches.map((m) => m.replace(/node-version:\s*/, ''));
assert.strictEqual(
  new Set(versions).size,
  1,
  `All jobs in release.yml should use a consistent node-version, got: ${versions.join(', ')}`
);

// Check Upload artifacts paths
assert.ok(workflowContent.includes('release/*.exe'), 'release.yml must upload .exe files');
assert.ok(workflowContent.includes('release/*.AppImage'), 'release.yml must upload .AppImage files');
assert.ok(workflowContent.includes('release/*.deb'), 'release.yml must upload .deb files');
assert.ok(workflowContent.includes('release/*.tar.gz'), 'release.yml must upload .tar.gz files');
assert.ok(workflowContent.includes('release/*.zip'), 'release.yml must upload .zip files');

// Check Release publish action
assert.ok(
  workflowContent.includes('softprops/action-gh-release@v2'),
  'release.yml must use softprops/action-gh-release@v2'
);
assert.ok(
  workflowContent.includes('GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}'),
  'release.yml must supply GITHUB_TOKEN to action-gh-release'
);

console.log('✔ Test 1 Passed: .github/workflows/release.yml is correctly configured for Windows & Linux releases.');

// 2. Validate package.json electron-builder build configurations
const pkgPath = path.join(rootDir, 'package.json');
assert.ok(fs.existsSync(pkgPath), 'package.json must exist');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

// Check build scripts
assert.ok(pkg.scripts?.['build:win'], 'package.json must have build:win script');
assert.ok(pkg.scripts?.['build:linux'], 'package.json must have build:linux script');
assert.ok(pkg.scripts?.['build:web'], 'package.json must have build:web script');

// Check electron-builder target formats
assert.ok(pkg.build?.win?.target?.includes('nsis'), 'package.json build.win must include nsis target');
assert.ok(pkg.build?.win?.target?.includes('portable'), 'package.json build.win must include portable target');
assert.ok(pkg.build?.win?.target?.includes('zip'), 'package.json build.win must include zip target');

assert.ok(pkg.build?.linux?.target?.includes('AppImage'), 'package.json build.linux must include AppImage target');
assert.ok(pkg.build?.linux?.target?.includes('deb'), 'package.json build.linux must include deb target');
assert.ok(pkg.build?.linux?.target?.includes('tar.gz'), 'package.json build.linux must include tar.gz target');

// Check files to package exist
for (const pattern of pkg.build?.files || []) {
  if (!pattern.includes('*')) {
    const filePath = path.join(rootDir, pattern);
    assert.ok(fs.existsSync(filePath), `package.json build.files entry "${pattern}" must exist on disk`);
  }
}

console.log('✔ Test 2 Passed: package.json electron-builder configuration valid for Windows & Linux packaging.');

console.log('\nAll Release & Packaging configuration tests passed successfully!\n');
