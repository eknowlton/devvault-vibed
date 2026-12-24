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

// Check that release.yml does not re-run tests redundantly (tests run on PRs only)
assert.ok(
  !workflowContent.includes('npm test') && !workflowContent.includes('npm run typecheck'),
  'release.yml should not redundantly re-run tests (tests run on PRs only)'
);
assert.ok(
  !workflowContent.includes('needs: [test'),
  'release.yml jobs must not depend on a removed test job'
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
assert.deepStrictEqual(
  pkg.build?.publish?.[0],
  { provider: 'github', owner: 'eknowlton', repo: 'devvault-vibed' },
  'package.json build.publish must point electron-updater at this GitHub Releases repository'
);
assert.ok(
  pkg.dependencies?.['electron-updater'],
  'package.json must include electron-updater for desktop app updates'
);

// Check files to package exist
for (const pattern of pkg.build?.files || []) {
  if (!pattern.includes('*')) {
    const filePath = path.join(rootDir, pattern);
    assert.ok(fs.existsSync(filePath), `package.json build.files entry "${pattern}" must exist on disk`);
  }
}

console.log('✔ Test 2 Passed: package.json electron-builder configuration valid for Windows & Linux packaging.');

// 3. Validate Windows NSIS installer, shortcuts, and application icon assets
const nsis = pkg.build?.nsis;
assert.ok(nsis, 'package.json build.nsis must be configured');
assert.strictEqual(nsis.oneClick, false, 'NSIS installer should use assisted wizard (oneClick: false)');
assert.strictEqual(nsis.allowElevation, true, 'NSIS installer must allow elevation for per-machine installs');
assert.strictEqual(nsis.allowToChangeInstallationDirectory, true, 'NSIS installer must allow changing install directory');
assert.strictEqual(nsis.createDesktopShortcut, true, 'NSIS installer must create Desktop shortcut');
assert.strictEqual(nsis.createStartMenuShortcut, true, 'NSIS installer must create Start Menu shortcut');
assert.strictEqual(nsis.menuCategory, 'DevVault', 'NSIS installer must configure Start Menu category');
assert.strictEqual(nsis.shortcutName, 'DevVault', 'NSIS installer must set shortcutName to DevVault');
assert.strictEqual(pkg.build?.win?.icon, 'assets/icon.ico', 'package.json build.win.icon must reference assets/icon.ico');
assert.strictEqual(nsis.installerIcon, 'assets/icon.ico', 'NSIS installerIcon must reference assets/icon.ico');
assert.strictEqual(nsis.uninstallerIcon, 'assets/icon.ico', 'NSIS uninstallerIcon must reference assets/icon.ico');

// Validate PNG & multi-resolution Windows ICO structure
const pngIconPath = path.join(rootDir, 'assets', 'icon.png');
const icoIconPath = path.join(rootDir, 'assets', 'icon.ico');
assert.ok(fs.existsSync(pngIconPath), 'assets/icon.png must exist');
assert.ok(fs.existsSync(icoIconPath), 'assets/icon.ico must exist');

const pngBuf = fs.readFileSync(pngIconPath);
assert.strictEqual(pngBuf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'assets/icon.png must be a valid PNG');
assert.strictEqual(pngBuf.readUInt32BE(16), 1024, 'assets/icon.png width must be 1024');
assert.strictEqual(pngBuf.readUInt32BE(20), 1024, 'assets/icon.png height must be 1024');

const icoBuf = fs.readFileSync(icoIconPath);
assert.strictEqual(icoBuf.readUInt16LE(0), 0, 'assets/icon.ico reserved header must be 0');
assert.strictEqual(icoBuf.readUInt16LE(2), 1, 'assets/icon.ico type header must be 1 (ICO)');
const icoCount = icoBuf.readUInt16LE(4);
assert.ok(icoCount >= 5, `assets/icon.ico should include multiple DPI icon frames, got ${icoCount}`);
const icoDims = new Set();
for (let i = 0; i < icoCount; i++) {
  const off = 6 + i * 16;
  icoDims.add(icoBuf[off] || 256);
}
for (const requiredSize of [16, 32, 48, 256]) {
  assert.ok(icoDims.has(requiredSize), `assets/icon.ico must include ${requiredSize}x${requiredSize} icon frame`);
}

const mainMjsContent = fs.readFileSync(path.join(rootDir, 'electron', 'main.mjs'), 'utf8');
assert.ok(mainMjsContent.includes("'icon.ico'"), 'electron/main.mjs must select icon.ico on win32');

// Validate version consistency & versioned artifactName templates
const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'));
assert.strictEqual(pkg.version, appJson.expo?.version, 'package.json version must match app.json expo.version');
assert.notStrictEqual(pkg.version, '1.0.0', 'package.json version must be updated from placeholder 1.0.0');

assert.strictEqual(nsis.artifactName, '${productName}-Setup-${version}.${ext}', 'NSIS installer artifactName must include ${version}');
assert.strictEqual(pkg.build?.portable?.artifactName, '${productName}-Portable-${version}.${ext}', 'Portable artifactName must include ${version}');
assert.strictEqual(pkg.build?.win?.artifactName, '${productName}-${version}-win-${arch}.${ext}', 'Win zip artifactName must include ${version}');
assert.strictEqual(pkg.build?.linux?.artifactName, '${productName}-${version}-linux-x64.${ext}', 'Linux artifactName must include ${version}');
assert.strictEqual(pkg.build?.deb?.artifactName, '${productName}-${version}-linux-amd64.${ext}', 'Linux deb artifactName must include ${version}');

assert.ok(
  workflowContent.includes('DevVault-Setup-${PKG_VER}.exe') &&
    workflowContent.includes('--publish never') &&
    workflowContent.includes('shell: bash'),
  'release.yml must build Windows NSIS installer via bash with --publish never and verify versioned DevVault-Setup-${PKG_VER}.exe'
);
assert.ok(
  workflowContent.includes('if-no-files-found: error'),
  'release.yml must error if expected release binaries are missing'
);
assert.ok(
  workflowContent.includes('gh release upload') && !workflowContent.includes('release-artifacts/**/*.exe'),
  'release.yml must upload release assets sequentially via gh release upload without duplicate recursive globs'
);
assert.ok(
  workflowContent.includes('release/latest*.yml') &&
    workflowContent.includes('release-artifacts/latest*.yml'),
  'release.yml must publish electron-builder update manifests from both platform builds'
);
assert.ok(
  workflowContent.includes('release/latest.yml') &&
    workflowContent.includes('release/latest-linux.yml'),
  'release.yml must fail builds that do not produce Windows and Linux updater manifests'
);

const readmeContent = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
assert.ok(
  readmeContent.includes(`https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-Setup-${pkg.version}.exe`),
  `README.md must link directly to DevVault-Setup-${pkg.version}.exe Windows installer`
);

console.log('✔ Test 3 Passed: Windows NSIS installer options, shortcuts, GitHub CI build checks, and icons verified.');

// 4. Validate Microsoft Store (AppX) packaging, CI publish job, and Store tile assets
assert.ok(pkg.scripts?.['build:win:store'], 'package.json must have build:win:store script');
assert.ok(!pkg.build?.win?.target?.includes('appx'), 'package.json build.win default targets must not require appx so standard releases work without Store config');
assert.ok(pkg.build?.appx?.identityName && pkg.build?.appx?.publisher, 'package.json build.appx must configure identityName and publisher');

for (const tileAsset of ['StoreLogo.png', 'Square44x44Logo.png', 'Square150x150Logo.png', 'Wide310x150Logo.png']) {
  const tilePath = path.join(rootDir, 'build', 'appx', tileAsset);
  assert.ok(fs.existsSync(tilePath), `Missing Microsoft Store tile asset: build/appx/${tileAsset}`);
}

assert.ok(workflowContent.includes('publish-msstore:'), 'release.yml must define publish-msstore job');
assert.ok(workflowContent.includes('build:win:store'), 'release.yml publish-msstore job must build .appx via build:win:store when enabled');
assert.ok(workflowContent.includes('microsoft/setup-msstore-cli@v1'), 'release.yml must set up msstore CLI');
assert.ok(workflowContent.includes('msstore publish'), 'release.yml must publish .appx via msstore CLI');

const mainJsContent = fs.readFileSync(path.join(rootDir, 'electron', 'main.mjs'), 'utf8');
assert.ok(mainJsContent.includes('process.windowsStore'), 'electron/main.mjs must disable autoUpdater for Microsoft Store installs');

console.log('✔ Test 4 Passed: Microsoft Store AppX packaging, tile assets, CI submission job, and updater guard verified.');

console.log('\nAll Release & Packaging configuration tests passed successfully!\n');
