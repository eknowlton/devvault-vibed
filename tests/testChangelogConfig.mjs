import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractReleaseNotes,
  normalizeVersion,
  promoteUnreleased,
  validateChangelog,
  validateCommitMessage,
} from '../scripts/changelog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing Changelog Format, Release Integration & Commit Validation...\n');

// 1. Validate root CHANGELOG.md
const changelogPath = path.join(rootDir, 'CHANGELOG.md');
assert.ok(fs.existsSync(changelogPath), 'CHANGELOG.md must exist at repository root');
const changelogContent = fs.readFileSync(changelogPath, 'utf8');

const validation = validateChangelog(changelogContent);
assert.ok(
  validation.valid,
  `CHANGELOG.md must pass Keep a Changelog validation. Errors:\n${validation.errors.join('\n')}`
);
assert.ok(
  validation.sections.some((s) => s.version === '1.2.6'),
  'CHANGELOG.md must document released version 1.2.6'
);
assert.ok(
  validation.sections.some((s) => s.version === '1.0.0'),
  'CHANGELOG.md must document initial release 1.0.0'
);

console.log(`✔ Test 1 Passed: CHANGELOG.md is valid (${validation.sections.length} sections verified).`);

// 2. Test release note extraction for tags and fallback behavior
assert.strictEqual(normalizeVersion('v1.2.6'), '1.2.6', 'normalizeVersion should strip leading v');
const v126Notes = extractReleaseNotes(changelogContent, 'v1.2.6');
assert.ok(v126Notes.found, 'extractReleaseNotes must find v1.2.6 section');
assert.strictEqual(v126Notes.sourceVersion, '1.2.6');
assert.ok(
  v126Notes.markdown.includes('AES-256-GCM'),
  'v1.2.6 extracted notes must describe encrypted team environment sharing'
);

const missingNoFallback = extractReleaseNotes(changelogContent, 'v99.99.99');
assert.strictEqual(missingNoFallback.found, false, 'Unknown version without fallback should return found: false');

const missingWithFallback = extractReleaseNotes(changelogContent, 'v99.99.99', { fallbackUnreleased: true });
assert.ok(missingWithFallback.found, 'Unknown version with fallbackUnreleased should fall back when [Unreleased] has items');
assert.strictEqual(missingWithFallback.sourceVersion, 'Unreleased');

console.log('✔ Test 2 Passed: Release note extraction works for tags and [Unreleased] fallback.');

// 3. Test promoting [Unreleased] into a new release section (in memory)
const sampleChangelog = `# Changelog

## [Unreleased]

### Added
- Support export to YAML.

### Fixed
- Fix tray focus issue.

## [1.2.6] - 2026-12-08

### Added
- Previous feature.

[Unreleased]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.6...HEAD
[1.2.6]: https://github.com/eknowlton/devvault-vibed/releases/tag/v1.2.6
`;

const promoted = promoteUnreleased(sampleChangelog, 'v1.3.0', '2026-12-15');
const promotedValidation = validateChangelog(promoted);
assert.ok(
  promotedValidation.valid,
  `Promoted changelog must remain valid. Errors:\n${promotedValidation.errors.join('\n')}`
);
assert.ok(promoted.includes('## [1.3.0] - 2026-12-15'), 'promoteUnreleased must add dated release heading');
assert.ok(
  promoted.includes('[Unreleased]: https://github.com/eknowlton/devvault-vibed/compare/v1.3.0...HEAD'),
  'promoteUnreleased must update [Unreleased] compare link'
);
assert.ok(
  promoted.includes('[1.3.0]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.6...v1.3.0'),
  'promoteUnreleased must add compare link for new release'
);

console.log('✔ Test 3 Passed: promoteUnreleased cleanly promotes [Unreleased] and updates compare links.');

// 4. Test Conventional Commit message validator
const validFeat = validateCommitMessage('feat(env): add encrypted sharing relay');
assert.strictEqual(validFeat.valid, true);
assert.strictEqual(validFeat.type, 'feat');
assert.strictEqual(validFeat.scope, 'env');
assert.strictEqual(validFeat.changelogSection, 'Added');

const validBreaking = validateCommitMessage('fix(api)!: enforce strict token header');
assert.strictEqual(validBreaking.valid, true);
assert.strictEqual(validBreaking.breaking, true);
assert.strictEqual(validBreaking.changelogSection, 'Fixed');

const validFooterBreaking = validateCommitMessage(
  'refactor(storage): normalize profile keys\n\nBREAKING CHANGE: legacy keys removed'
);
assert.strictEqual(validFooterBreaking.valid, true);
assert.strictEqual(validFooterBreaking.breaking, true);

const validMerge = validateCommitMessage('Merge pull request #42 from eknowlton/feat-changelog');
assert.strictEqual(validMerge.valid, true);
assert.strictEqual(validMerge.skipped, true);

const invalidCasual = validateCommitMessage('added some stuff and fixed things');
assert.strictEqual(invalidCasual.valid, false, 'Casual non-conventional commits must fail validation');

const invalidType = validateCommitMessage('feature(ui): invalid type name');
assert.strictEqual(invalidType.valid, false, 'Unsupported commit type must fail validation');

console.log('✔ Test 4 Passed: Conventional Commit validation accepts valid headers/footers and rejects invalid ones.');

// 5. Verify .github/workflows/release.yml attaches CHANGELOG.md & sets release body_path
const releaseWorkflow = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'release.yml'), 'utf8');
assert.ok(
  releaseWorkflow.includes('scripts/changelog.mjs extract'),
  'release.yml must extract tag notes using scripts/changelog.mjs'
);
assert.ok(
  releaseWorkflow.includes('body_path: ${{ steps.changelog.outputs.body_path }}'),
  'release.yml must pass extracted changelog notes as release body_path'
);
assert.ok(
  releaseWorkflow.includes('cp CHANGELOG.md release-artifacts/CHANGELOG.md') &&
    releaseWorkflow.includes('release-artifacts/CHANGELOG.md'),
  'release.yml must stage and upload CHANGELOG.md as a release asset'
);

console.log('✔ Test 5 Passed: .github/workflows/release.yml populates release description and uploads CHANGELOG.md asset.');

// 6. Verify documentation, templates, hooks, and package.json scripts
const contributingPath = path.join(rootDir, 'CONTRIBUTING.md');
assert.ok(fs.existsSync(contributingPath), 'CONTRIBUTING.md must exist');
const contributingContent = fs.readFileSync(contributingPath, 'utf8');
assert.ok(contributingContent.includes('Conventional Commits'), 'CONTRIBUTING.md must document Conventional Commits');
assert.ok(contributingContent.includes('Keep a Changelog'), 'CONTRIBUTING.md must document Keep a Changelog format');
assert.ok(contributingContent.includes('npm run changelog:release'), 'CONTRIBUTING.md must document cutting releases');

const prTemplatePath = path.join(rootDir, '.github', 'PULL_REQUEST_TEMPLATE.md');
assert.ok(fs.existsSync(prTemplatePath), '.github/PULL_REQUEST_TEMPLATE.md must exist');
assert.ok(
  fs.readFileSync(prTemplatePath, 'utf8').includes('CHANGELOG.md'),
  '.github/PULL_REQUEST_TEMPLATE.md must remind contributors to update CHANGELOG.md'
);

assert.ok(fs.existsSync(path.join(rootDir, '.gitmessage')), '.gitmessage template must exist');
assert.ok(fs.existsSync(path.join(rootDir, '.githooks', 'commit-msg')), '.githooks/commit-msg hook must exist');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
for (const scriptName of ['changelog:validate', 'changelog:extract', 'changelog:release', 'commit:check']) {
  assert.ok(pkg.scripts?.[scriptName], `package.json must expose "${scriptName}" script`);
}

console.log('✔ Test 6 Passed: Contributor docs, PR template, commit hook, and npm scripts verified.');
console.log('\nAll Changelog & Release Notes tests passed successfully!\n');
