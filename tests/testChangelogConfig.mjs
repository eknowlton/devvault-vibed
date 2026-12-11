import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildAppChangelogData,
  extractReleaseNotes,
  normalizeVersion,
  promoteUnreleased,
  validateChangelog,
  validateCommitMessage,
} from '../scripts/changelog.mjs';
import {
  BUNDLED_APP_VERSION,
  BUNDLED_CHANGELOG_MARKDOWN,
} from '../src/data/changelogData.ts';
import {
  parseChangelogMarkdown,
  parseInlineMarkdown,
  resolveRunningVersion,
} from '../src/utils/changelogParser.ts';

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
for (const scriptName of ['changelog:validate', 'changelog:sync', 'changelog:extract', 'changelog:release', 'commit:check']) {
  assert.ok(pkg.scripts?.[scriptName], `package.json must expose "${scriptName}" script`);
}

console.log('✔ Test 6 Passed: Contributor docs, PR template, commit hook, and npm scripts verified.');

// 7. Verify bundled src/data/changelogData.ts is synced with CHANGELOG.md and package.json
const bundledDataPath = path.join(rootDir, 'src', 'data', 'changelogData.ts');
assert.ok(fs.existsSync(bundledDataPath), 'src/data/changelogData.ts must exist');
assert.strictEqual(
  BUNDLED_APP_VERSION,
  normalizeVersion(pkg.version),
  'BUNDLED_APP_VERSION must match package.json version'
);
assert.strictEqual(
  BUNDLED_CHANGELOG_MARKDOWN.trim(),
  changelogContent.replace(/\r\n/g, '\n').trim(),
  'BUNDLED_CHANGELOG_MARKDOWN must match CHANGELOG.md (run npm run changelog:sync if out of date)'
);
const generatedSnippet = buildAppChangelogData(changelogContent, pkg.version);
assert.ok(generatedSnippet.includes('export const BUNDLED_APP_VERSION'));
assert.ok(generatedSnippet.includes('export const BUNDLED_CHANGELOG_MARKDOWN'));

console.log('✔ Test 7 Passed: Bundled app changelog data is synchronized with CHANGELOG.md and package.json.');

// 8. Verify in-app changelog parser focuses current version and separates previous versions
const focusedLatest = parseChangelogMarkdown(changelogContent, 'v1.2.6');
assert.strictEqual(focusedLatest.currentVersion, '1.2.6');
assert.strictEqual(focusedLatest.exactVersionMatch, true);
assert.strictEqual(focusedLatest.focusedSection?.version, '1.2.6');
assert.ok(focusedLatest.focusedSection?.subsections.some((s) => s.title === 'Added'));
assert.ok(
  focusedLatest.previousSections.some((s) => s.version === '1.0.0'),
  'Previous versions list must include 1.0.0'
);
assert.ok(
  !focusedLatest.previousSections.some((s) => s.version === '1.2.6'),
  'Focused current version must not be duplicated in previousSections'
);

const focusedPkg = parseChangelogMarkdown(changelogContent, pkg.version);
assert.strictEqual(focusedPkg.exactVersionMatch, true);
assert.strictEqual(focusedPkg.focusedSection?.version, pkg.version);
assert.ok(
  focusedPkg.previousSections.every((s) => s.version !== pkg.version),
  'Previous versions must exclude focused version'
);

const fallbackParsed = parseChangelogMarkdown(changelogContent, 'v99.0.0');
assert.strictEqual(fallbackParsed.exactVersionMatch, false);
assert.ok(fallbackParsed.focusedSection !== null, 'Fallback parse must still select a focused section');

assert.strictEqual(resolveRunningVersion('v1.2.8', '1.0.11'), '1.2.8');
assert.strictEqual(resolveRunningVersion('', '1.0.11'), '1.0.11');

const inlineTokens = parseInlineMarkdown(
  'Added **Changelog** via `CHANGELOG.md` ([docs](https://example.com)).'
);
assert.ok(inlineTokens.some((t) => t.type === 'bold' && t.content === 'Changelog'));
assert.ok(inlineTokens.some((t) => t.type === 'code' && t.content === 'CHANGELOG.md'));
assert.ok(
  inlineTokens.some((t) => t.type === 'link' && t.content === 'docs' && t.url === 'https://example.com')
);

console.log('✔ Test 8 Passed: In-app changelog parser focuses current version and parses inline markdown.');

// 9. Verify UI wiring for version display, ChangelogModal, links, and collapsed previous versions
const changelogModalPath = path.join(rootDir, 'src', 'components', 'ChangelogModal.tsx');
assert.ok(fs.existsSync(changelogModalPath), 'src/components/ChangelogModal.tsx must exist');
const changelogModalSrc = fs.readFileSync(changelogModalPath, 'utf8');
assert.ok(changelogModalSrc.includes('CURRENT VERSION'), 'ChangelogModal must highlight CURRENT VERSION');
assert.ok(changelogModalSrc.includes('PREVIOUS VERSIONS'), 'ChangelogModal must group PREVIOUS VERSIONS');
assert.ok(changelogModalSrc.includes('useState<Record<string, boolean>>({})'), 'Previous versions must default to collapsed');
assert.ok(changelogModalSrc.includes('GITHUB_CHANGELOG_URL'), 'ChangelogModal must link to full CHANGELOG.md');

const sidebarSrc = fs.readFileSync(path.join(rootDir, 'src', 'components', 'Sidebar.tsx'), 'utf8');
assert.ok(sidebarSrc.includes('onOpenChangelog'), 'Sidebar must expose changelog link trigger');
assert.ok(sidebarSrc.includes('v{appVersion}'), 'Sidebar must display current appVersion');

const updateModalSrc = fs.readFileSync(path.join(rootDir, 'src', 'components', 'UpdateModal.tsx'), 'utf8');
assert.ok(updateModalSrc.includes('View Changelog'), 'UpdateModal must link to ChangelogModal');

const appSrc = fs.readFileSync(path.join(rootDir, 'App.tsx'), 'utf8');
assert.ok(appSrc.includes('<ChangelogModal'), 'App.tsx must render ChangelogModal');
assert.ok(appSrc.includes('resolveRunningVersion'), 'App.tsx must resolve running appVersion');

const landingSrc = fs.readFileSync(path.join(rootDir, 'landing', 'src', 'app', 'page.tsx'), 'utf8');
assert.ok(
  landingSrc.includes('https://github.com/eknowlton/devvault-vibed/blob/master/CHANGELOG.md'),
  'Landing page footer must link to CHANGELOG.md'
);

console.log('✔ Test 9 Passed: In-app version display, ChangelogModal, and links are properly wired.');
console.log('\nAll Changelog & Release Notes tests passed successfully!\n');
