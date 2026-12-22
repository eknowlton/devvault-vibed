import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateChangelog } from '../scripts/changelog.mjs';
import {
  buildBranchProtectionPayload,
  DEFAULT_REQUIRED_CHECKS,
  parseGitHubRepoFromRemote,
} from '../scripts/branch-protection.mjs';
import {
  buildChangelogEntriesFromCommits,
  compareSemver,
  determineBumpFromCommits,
  incrementSemver,
  injectAutoChangelogEntries,
  maxSemver,
  parseSemver,
  syncProjectVersionFiles,
  updateLandingPageVersion,
  updateReadmeVersion,
  verifyVersionConsistency,
} from '../scripts/version.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing PR Version Bump, SemVer Resolution & Auto-Tag Workflows...\n');

// 1. SemVer parsing, comparison, max, and increment
assert.deepStrictEqual(parseSemver('v1.2.10'), {
  major: 1,
  minor: 2,
  patch: 10,
  prerelease: null,
  raw: '1.2.10',
});
assert.strictEqual(parseSemver('invalid'), null);
assert.strictEqual(compareSemver('1.2.10', '1.0.11'), 1);
assert.strictEqual(compareSemver('v1.2.10', '1.2.10'), 0);
assert.strictEqual(compareSemver('1.3.0-beta.1', '1.3.0'), -1);
assert.strictEqual(maxSemver(['1.0.11', 'v1.2.10', 'v1.2.9', 'bad']), '1.2.10');
assert.strictEqual(incrementSemver('1.2.10', 'patch'), '1.2.11');
assert.strictEqual(incrementSemver('1.2.10', 'minor'), '1.3.0');
assert.strictEqual(incrementSemver('1.2.10', 'major'), '2.0.0');

console.log('✔ Test 1 Passed: SemVer parsing, comparison, maxSemver, and increments work accurately.');

// 2. Conventional Commit bump detection
assert.strictEqual(
  determineBumpFromCommits(['fix(api): handle empty body', 'docs: update readme']),
  'patch'
);
assert.strictEqual(
  determineBumpFromCommits(['fix(api): handle empty body', 'feat(ui): add dark themes']),
  'minor'
);
assert.strictEqual(
  determineBumpFromCommits(['feat(ui): add dark themes', 'feat(api)!: rename endpoint']),
  'major'
);
assert.strictEqual(
  determineBumpFromCommits([
    'chore(release): prepare v1.3.0',
    'Merge pull request #10 from eknowlton/develop',
  ]),
  'none'
);
assert.strictEqual(
  determineBumpFromCommits(['docs: clarify setup'], { fallbackPatch: true }),
  'patch'
);
assert.strictEqual(
  determineBumpFromCommits(['docs: clarify setup'], { fallbackPatch: false }),
  'none'
);

console.log('✔ Test 2 Passed: Conventional Commit bump detection prioritizes major > minor > patch.');

// 3. Auto-changelog generation and preservation of manual [Unreleased] notes
const generated = buildChangelogEntriesFromCommits([
  'feat(env): support encrypted sharing',
  'fix(ui): fix scroll overlap',
  'chore(release): prepare v1.3.0',
]);
assert.ok(generated.includes('### Added') && generated.includes('Support encrypted sharing'));
assert.ok(generated.includes('### Fixed') && generated.includes('Fix scroll overlap'));
assert.ok(!generated.includes('prepare v1.3.0'));

const emptyChangelog = `# Changelog

## [Unreleased]

## [1.2.10] - 2026-12-10

### Fixed
- Previous fix.

[Unreleased]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.10...HEAD
[1.2.10]: https://github.com/eknowlton/devvault-vibed/releases/tag/v1.2.10
`;
const injectedEmpty = injectAutoChangelogEntries(emptyChangelog, generated);
assert.ok(injectedEmpty.includes('### Added'), 'Empty [Unreleased] should be populated from commits');

const manualChangelog = `# Changelog

## [Unreleased]

### Added
- Custom handcrafted release note.

## [1.2.10] - 2026-12-10

### Fixed
- Previous fix.

[Unreleased]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.10...HEAD
[1.2.10]: https://github.com/eknowlton/devvault-vibed/releases/tag/v1.2.10
`;
const preservedManual = injectAutoChangelogEntries(manualChangelog, generated);
assert.strictEqual(preservedManual, manualChangelog, 'Manual [Unreleased] entries must be preserved untouched');

console.log('✔ Test 3 Passed: Changelog generation populates empty [Unreleased] and preserves manual entries.');

// 4. README & Landing page updaters
const sampleReadme = `
[Setup](https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-Setup-1.0.11.exe)
[Portable](https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-Portable-1.0.11.exe)
[WinZip](https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-1.0.11-win-x64.zip)
[AppImage](https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-1.0.11-linux-x64.AppImage)
[Deb](https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-1.0.11-linux-amd64.deb)
[Tar](https://github.com/eknowlton/devvault-vibed/releases/latest/download/DevVault-1.0.11-linux-x64.tar.gz)
git tag v1.0.11
git push origin v1.0.11
`;
const updatedReadme = updateReadmeVersion(sampleReadme, '1.3.0');
assert.ok(updatedReadme.includes('DevVault-Setup-1.3.0.exe'));
assert.ok(updatedReadme.includes('DevVault-Portable-1.3.0.exe'));
assert.ok(updatedReadme.includes('DevVault-1.3.0-win-x64.zip'));
assert.ok(updatedReadme.includes('DevVault-1.3.0-linux-x64.AppImage'));
assert.ok(updatedReadme.includes('DevVault-1.3.0-linux-amd64.deb'));
assert.ok(updatedReadme.includes('DevVault-1.3.0-linux-x64.tar.gz'));
assert.ok(updatedReadme.includes('git tag v1.3.0'));
assert.ok(updatedReadme.includes('git push origin v1.3.0'));

const sampleLanding = 'const DEFAULT_VERSION = "1.0.11";\nexport default function Page() {}';
const updatedLanding = updateLandingPageVersion(sampleLanding, '1.3.0');
assert.ok(updatedLanding.includes('const DEFAULT_VERSION = "1.3.0";'));

console.log('✔ Test 4 Passed: README.md and landing/src/app/page.tsx version replacers update all references.');

// 5. End-to-end syncProjectVersionFiles & verifyVersionConsistency in temp workspace
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devvault-version-test-'));
try {
  fs.mkdirSync(path.join(tmpDir, 'landing', 'src', 'app'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'src', 'data'), { recursive: true });

  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'devvault', version: '1.0.11' }, null, 2));
  fs.writeFileSync(
    path.join(tmpDir, 'package-lock.json'),
    JSON.stringify({ name: 'devvault', version: '1.0.11', packages: { '': { version: '1.0.11' } } }, null, 2)
  );
  fs.writeFileSync(path.join(tmpDir, 'app.json'), JSON.stringify({ expo: { version: '1.0.11' } }, null, 2));
  fs.writeFileSync(path.join(tmpDir, 'README.md'), sampleReadme);
  fs.writeFileSync(path.join(tmpDir, 'landing', 'src', 'app', 'page.tsx'), sampleLanding);
  fs.writeFileSync(path.join(tmpDir, 'CHANGELOG.md'), emptyChangelog);

  const syncResult = syncProjectVersionFiles('1.3.0', {
    rootDir: tmpDir,
    releaseDate: '2026-12-15',
    commitMessages: ['feat(ci): add automated PR version bump'],
  });
  assert.strictEqual(syncResult.version, '1.3.0');
  assert.ok(syncResult.updatedFiles.includes('package.json'));
  assert.ok(syncResult.updatedFiles.includes('package-lock.json'));
  assert.ok(syncResult.updatedFiles.includes('app.json'));
  assert.ok(syncResult.updatedFiles.includes('README.md'));
  assert.ok(syncResult.updatedFiles.includes('landing/src/app/page.tsx'));
  assert.ok(syncResult.updatedFiles.includes('CHANGELOG.md'));
  assert.ok(syncResult.updatedFiles.includes('src/data/changelogData.ts'));

  const verification = verifyVersionConsistency(tmpDir);
  assert.strictEqual(verification.valid, true, `Expected valid consistency, got: ${verification.errors.join('; ')}`);
  assert.strictEqual(verification.version, '1.3.0');

  const chContent = fs.readFileSync(path.join(tmpDir, 'CHANGELOG.md'), 'utf8');
  assert.ok(validateChangelog(chContent).valid, 'Promoted CHANGELOG.md must remain valid');
  assert.ok(chContent.includes('## [1.3.0] - 2026-12-15'));

  // Break app.json intentionally and ensure verifyVersionConsistency catches it
  fs.writeFileSync(path.join(tmpDir, 'app.json'), JSON.stringify({ expo: { version: '1.0.11' } }, null, 2));
  const brokenVerification = verifyVersionConsistency(tmpDir);
  assert.strictEqual(brokenVerification.valid, false, 'verifyVersionConsistency must catch mismatched app.json');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('✔ Test 5 Passed: Full version sync and consistency verification work across all project files.');

// 6. Verify GitHub Actions workflows, package.json scripts, and hooks exist and are configured
const prBumpPath = path.join(rootDir, '.github', 'workflows', 'pr-version-bump.yml');
assert.ok(fs.existsSync(prBumpPath), '.github/workflows/pr-version-bump.yml must exist');
const prBumpContent = fs.readFileSync(prBumpPath, 'utf8');
assert.ok(prBumpContent.includes('branches: [ master, main ]'), 'pr-version-bump.yml must target master and main');
assert.ok(prBumpContent.includes('skip-version-bump'), 'pr-version-bump.yml must support skip-version-bump label');
assert.ok(prBumpContent.includes('scripts/version.mjs check'), 'pr-version-bump.yml must check existing manual bumps');
assert.ok(prBumpContent.includes('scripts/version.mjs bump'), 'pr-version-bump.yml must bump version when needed');
assert.ok(prBumpContent.includes('chore(release): prepare v'), 'pr-version-bump.yml must commit using Conventional Commits');

const autoTagPath = path.join(rootDir, '.github', 'workflows', 'auto-tag-release.yml');
assert.ok(fs.existsSync(autoTagPath), '.github/workflows/auto-tag-release.yml must exist');
const autoTagContent = fs.readFileSync(autoTagPath, 'utf8');
assert.ok(autoTagContent.includes('branches: [ master, main ]'), 'auto-tag-release.yml must trigger on master and main');
assert.ok(autoTagContent.includes('git tag -a "$TAG"'), 'auto-tag-release.yml must create an annotated git tag');
assert.ok(autoTagContent.includes('uses: ./.github/workflows/release.yml'), 'auto-tag-release.yml must invoke release.yml when using GITHUB_TOKEN');

const releaseContent = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'release.yml'), 'utf8');
assert.ok(releaseContent.includes('workflow_call:'), 'release.yml must support workflow_call for auto-tag-release.yml');

const ciContent = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'ci.yml'), 'utf8');
assert.ok(ciContent.includes('develop'), 'ci.yml must run CI checks on develop branch pushes');

const prePushPath = path.join(rootDir, '.githooks', 'pre-push');
assert.ok(fs.existsSync(prePushPath), '.githooks/pre-push hook must exist');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
for (const scriptName of ['version:check', 'version:bump', 'version:sync', 'version:verify', 'github:protect']) {
  assert.ok(pkg.scripts?.[scriptName], `package.json must expose "${scriptName}" script`);
}

const repoVerify = verifyVersionConsistency(rootDir);
assert.strictEqual(repoVerify.valid, true, `Repository version consistency failed: ${repoVerify.errors.join('; ')}`);

console.log('✔ Test 6 Passed: PR bump, auto-tag workflows, release workflow_call, pre-push hook, and npm scripts verified.');

// 7. Verify branch protection helper, workflow, and CI required-check alignment
assert.deepStrictEqual(
  parseGitHubRepoFromRemote('git@github.com:eknowlton/devvault-vibed.git'),
  { owner: 'eknowlton', repo: 'devvault-vibed' }
);
assert.deepStrictEqual(
  parseGitHubRepoFromRemote('https://github.com/eknowlton/devvault-vibed.git'),
  { owner: 'eknowlton', repo: 'devvault-vibed' }
);

const protectionPayload = buildBranchProtectionPayload();
assert.strictEqual(protectionPayload.required_status_checks.strict, true);
assert.strictEqual(protectionPayload.enforce_admins, true);
assert.strictEqual(protectionPayload.allow_force_pushes, false);
assert.deepStrictEqual(
  protectionPayload.required_status_checks.checks.map((c) => c.context),
  DEFAULT_REQUIRED_CHECKS
);
assert.ok(ciContent.includes(`name: ${DEFAULT_REQUIRED_CHECKS[0]}`), 'ci.yml job name must match required check');
assert.ok(ciContent.includes('npm run changelog:validate'), 'ci.yml must validate CHANGELOG.md');
assert.ok(ciContent.includes('npm run version:verify'), 'ci.yml must verify version consistency');
assert.ok(
  prBumpContent.includes(`name: ${DEFAULT_REQUIRED_CHECKS[1]}`),
  'pr-version-bump.yml job name must match required check'
);
assert.ok(prBumpContent.includes('statuses: write'), 'pr-version-bump.yml must declare statuses: write');

const protectWorkflowPath = path.join(rootDir, '.github', 'workflows', 'enforce-branch-protection.yml');
assert.ok(fs.existsSync(protectWorkflowPath), '.github/workflows/enforce-branch-protection.yml must exist');
const protectWorkflow = fs.readFileSync(protectWorkflowPath, 'utf8');
assert.ok(protectWorkflow.includes('scripts/branch-protection.mjs apply'), 'enforce-branch-protection.yml must invoke branch-protection.mjs');

console.log('✔ Test 7 Passed: Branch protection ruleset helper, workflow, and required check names match.');
console.log('\nAll PR Version Bump & Auto-Tag workflow tests passed successfully!\n');
