#!/usr/bin/env node

/**
 * DevVault Version & Release Automation Utility
 *
 * Zero-dependency ESM CLI and library for:
 *  - Calculating the next SemVer version from Conventional Commits & git tags
 *  - Checking whether a PR or branch still needs a version bump vs master/main & tags
 *  - Syncing versions across package.json, package-lock.json, app.json, README.md,
 *    landing/src/app/page.tsx, CHANGELOG.md, and src/data/changelogData.ts
 *  - Verifying version consistency across all project files
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMMIT_TYPES,
  normalizeVersion,
  parseChangelog,
  promoteUnreleased,
  syncAppChangelog,
  validateChangelog,
  validateCommitMessage,
} from './changelog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const BUMP_RANK = { none: 0, patch: 1, minor: 2, major: 3 };

/**
 * Parse a SemVer string (with optional leading "v") into numeric parts.
 * @param {string} raw
 * @returns {{ major: number, minor: number, patch: number, prerelease: string | null, raw: string } | null}
 */
export function parseSemver(raw) {
  const clean = normalizeVersion(raw);
  const match = clean.match(SEMVER_RE);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || null,
    raw: clean,
  };
}

/**
 * Compare two SemVer strings. Returns -1, 0, or 1.
 * @param {string} aRaw
 * @param {string} bRaw
 * @returns {number}
 */
export function compareSemver(aRaw, bRaw) {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;

  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;

  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  return a.prerelease < b.prerelease ? -1 : 1;
}

/**
 * Return the highest valid SemVer string from a list of version/tag strings.
 * @param {string[]} versions
 * @returns {string}
 */
export function maxSemver(versions) {
  let best = null;
  for (const candidate of versions) {
    const parsed = parseSemver(candidate);
    if (!parsed) continue;
    if (!best || compareSemver(parsed.raw, best) > 0) {
      best = parsed.raw;
    }
  }
  return best || '0.0.0';
}

/**
 * Increment a SemVer X.Y.Z version by major, minor, or patch.
 * @param {string} version
 * @param {'major' | 'minor' | 'patch' | 'none'} bumpType
 * @returns {string}
 */
export function incrementSemver(version, bumpType) {
  const parsed = parseSemver(version);
  if (!parsed) {
    throw new Error(`Invalid SemVer version "${version}". Expected X.Y.Z.`);
  }
  if (bumpType === 'none') return `${parsed.major}.${parsed.minor}.${parsed.patch}`;
  if (bumpType === 'major') return `${parsed.major + 1}.0.0`;
  if (bumpType === 'minor') return `${parsed.major}.${parsed.minor + 1}.0`;
  if (bumpType === 'patch') return `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`;
  throw new Error(`Unsupported bump type "${bumpType}". Expected major, minor, patch, or none.`);
}

function isReleasePrepCommit(rawMessage) {
  const firstLine = String(rawMessage || '').trim().split('\n')[0] || '';
  return /^chore\(release\):/i.test(firstLine) || /^Merge /i.test(firstLine);
}

/**
 * Determine the highest SemVer bump level from an array of raw commit messages.
 * @param {string[]} messages
 * @param {{ fallbackPatch?: boolean }} [options]
 * @returns {'major' | 'minor' | 'patch' | 'none'}
 */
export function determineBumpFromCommits(messages, options = {}) {
  const { fallbackPatch = true } = options;
  let highest = 'none';
  let relevantCount = 0;

  for (const msg of messages) {
    if (!msg || isReleasePrepCommit(msg)) continue;
    relevantCount++;

    const parsed = validateCommitMessage(msg);
    let commitBump = 'none';

    if (parsed.valid && !parsed.skipped) {
      if (parsed.breaking) {
        commitBump = 'major';
      } else if (parsed.type && COMMIT_TYPES[parsed.type]) {
        commitBump = COMMIT_TYPES[parsed.type].semver || 'none';
      }
    }

    if (BUMP_RANK[commitBump] > BUMP_RANK[highest]) {
      highest = commitBump;
    }
  }

  if (highest === 'none' && relevantCount > 0 && fallbackPatch) {
    return 'patch';
  }
  return highest;
}

function formatBulletDescription(description, scope) {
  const trimmed = String(description || '').trim();
  if (!trimmed) return '';
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const withPeriod = /[.!?`)]$/.test(capitalized) ? capitalized : `${capitalized}.`;
  return scope ? `**(${scope})** ${withPeriod}` : withPeriod;
}

/**
 * Generate Keep a Changelog subsection markdown from Conventional Commit messages.
 * @param {string[]} messages
 * @returns {string}
 */
export function buildChangelogEntriesFromCommits(messages) {
  const buckets = new Map([
    ['Added', []],
    ['Fixed', []],
    ['Security', []],
    ['Removed', []],
    ['Changed', []],
  ]);

  const fallbackChanged = [];

  for (const msg of messages) {
    if (!msg || isReleasePrepCommit(msg)) continue;
    const parsed = validateCommitMessage(msg);
    if (!parsed.valid || parsed.skipped) {
      const firstLine = String(msg).trim().split('\n')[0]?.trim();
      if (firstLine) {
        fallbackChanged.push(`- ${formatBulletDescription(firstLine, null)}`);
      }
      continue;
    }

    const bullet = `- ${formatBulletDescription(parsed.description, parsed.scope)}`;
    // Skip low-signal chore/ci/test commits unless no user-facing commits exist
    if (parsed.type === 'ci' || parsed.type === 'test' || parsed.type === 'chore') {
      fallbackChanged.push(bullet);
      continue;
    }

    const section = parsed.changelogSection || 'Changed';
    if (!buckets.has(section)) buckets.set(section, []);
    buckets.get(section).push(bullet);
  }

  const sectionsOut = [];
  for (const [heading, items] of buckets.entries()) {
    if (items.length > 0) {
      sectionsOut.push(`### ${heading}\n${items.join('\n')}`);
    }
  }

  if (sectionsOut.length === 0 && fallbackChanged.length > 0) {
    sectionsOut.push(`### Changed\n${fallbackChanged.join('\n')}`);
  }

  if (sectionsOut.length === 0) {
    sectionsOut.push('### Changed\n- Maintenance and release preparation updates.');
  }

  return sectionsOut.join('\n\n');
}

/**
 * Populate an empty [Unreleased] section in CHANGELOG.md with generated commit entries.
 * Existing user-written [Unreleased] entries are preserved untouched.
 * @param {string} changelogContent
 * @param {string} generatedMarkdown
 * @returns {string}
 */
export function injectAutoChangelogEntries(changelogContent, generatedMarkdown) {
  const parsed = parseChangelog(changelogContent);
  const unreleased = parsed.sections.find((s) => s.version === 'Unreleased');
  if (!unreleased) {
    throw new Error('CHANGELOG.md does not contain an "## [Unreleased]" section.');
  }
  if (unreleased.body && unreleased.body.trim().length > 0) {
    return changelogContent;
  }

  const lines = [...parsed.lines];
  const insertAt = unreleased.lineNumber; // right after "## [Unreleased]"
  const insertion = ['', ...generatedMarkdown.trim().split('\n')];
  lines.splice(insertAt, 0, ...insertion);
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}`;
}

/**
 * Update versioned download links and tag instructions inside README.md.
 * @param {string} readmeContent
 * @param {string} version
 * @returns {string}
 */
export function updateReadmeVersion(readmeContent, version) {
  const ver = normalizeVersion(version);
  return String(readmeContent)
    .replace(/DevVault-Setup-\d+\.\d+\.\d+\.exe/g, `DevVault-Setup-${ver}.exe`)
    .replace(/DevVault-Portable-\d+\.\d+\.\d+\.exe/g, `DevVault-Portable-${ver}.exe`)
    .replace(/DevVault-\d+\.\d+\.\d+-win-x64\.zip/g, `DevVault-${ver}-win-x64.zip`)
    .replace(/DevVault-\d+\.\d+\.\d+-linux-x64\.AppImage/g, `DevVault-${ver}-linux-x64.AppImage`)
    .replace(/DevVault-\d+\.\d+\.\d+-linux-amd64\.deb/g, `DevVault-${ver}-linux-amd64.deb`)
    .replace(/DevVault-\d+\.\d+\.\d+-linux-x64\.tar\.gz/g, `DevVault-${ver}-linux-x64.tar.gz`)
    .replace(/(git tag(?:\s+-a)?\s+)v\d+\.\d+\.\d+/g, `$1v${ver}`)
    .replace(/(git push origin\s+)v\d+\.\d+\.\d+/g, `$1v${ver}`);
}

/**
 * Update DEFAULT_VERSION inside landing/src/app/page.tsx.
 * @param {string} landingContent
 * @param {string} version
 * @returns {string}
 */
export function updateLandingPageVersion(landingContent, version) {
  const ver = normalizeVersion(version);
  const pattern = /(const\s+DEFAULT_VERSION\s*=\s*["'])\d+\.\d+\.\d+(["'];)/;
  if (!pattern.test(landingContent)) {
    throw new Error('Could not find DEFAULT_VERSION constant in landing/src/app/page.tsx.');
  }
  return landingContent.replace(pattern, `$1${ver}$2`);
}

function runGit(args, cwd = ROOT_DIR) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

function getGitTags(cwd = ROOT_DIR) {
  const out = runGit(['tag', '--list', 'v*'], cwd);
  if (!out) return [];
  return out
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function resolveDefaultBaseRef(cwd = ROOT_DIR) {
  for (const candidate of ['origin/master', 'origin/main', 'master', 'main']) {
    if (runGit(['rev-parse', '--verify', candidate], cwd)) {
      return candidate;
    }
  }
  return null;
}

function getBasePackageVersion(baseRef, cwd = ROOT_DIR) {
  if (!baseRef) return null;
  const raw = runGit(['show', `${baseRef}:package.json`], cwd);
  if (!raw) return null;
  try {
    const pkg = JSON.parse(raw);
    return normalizeVersion(pkg.version);
  } catch {
    return null;
  }
}

function getCommitMessages(rangeSpec, cwd = ROOT_DIR) {
  const args = ['log', '--format=%B%x1e'];
  if (rangeSpec) {
    args.push(rangeSpec);
  } else {
    args.push('-n', '20');
  }
  const out = runGit(args, cwd);
  if (!out) return [];
  return out
    .split('\x1e')
    .map((m) => m.trim())
    .filter(Boolean);
}

/**
 * Inspect current repository version state relative to base branch and git tags.
 * @param {{ rootDir?: string, baseRef?: string | null, overrideBump?: string | null }} [options]
 */
export function inspectVersionState(options = {}) {
  const rootDir = options.rootDir || ROOT_DIR;
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const currentVersion = normalizeVersion(pkg.version);

  const baseRef = options.baseRef === undefined ? resolveDefaultBaseRef(rootDir) : options.baseRef;
  const baseVersion = getBasePackageVersion(baseRef, rootDir);
  const tags = getGitTags(rootDir);
  const highestTagVersion = maxSemver(tags);
  const baselineVersion = maxSemver([baseVersion || '0.0.0', highestTagVersion]);

  const commitRange = baseRef
    ? `${baseRef}..HEAD`
    : highestTagVersion !== '0.0.0'
      ? `v${highestTagVersion}..HEAD`
      : null;

  const commitMessages = getCommitMessages(commitRange, rootDir);
  const detectedBump = determineBumpFromCommits(commitMessages, { fallbackPatch: true });

  const override = options.overrideBump ? String(options.overrideBump).toLowerCase() : null;
  const effectiveBump =
    override && ['major', 'minor', 'patch'].includes(override)
      ? override
      : detectedBump === 'none'
        ? 'patch'
        : detectedBump;

  const targetFromBaseline = incrementSemver(baselineVersion, effectiveBump);

  const alreadyAheadOfBaseline = compareSemver(currentVersion, baselineVersion) > 0;
  const overrideRequiresHigher =
    Boolean(override && ['major', 'minor', 'patch'].includes(override)) &&
    compareSemver(currentVersion, targetFromBaseline) < 0;

  const needsBump = !alreadyAheadOfBaseline || overrideRequiresHigher;
  const nextVersion = needsBump ? targetFromBaseline : currentVersion;

  return {
    currentVersion,
    baseRef,
    baseVersion,
    highestTagVersion,
    baselineVersion,
    commitCount: commitMessages.length,
    commitMessages,
    detectedBump,
    effectiveBump,
    nextVersion,
    needsBump,
    alreadyAheadOfBaseline,
    tagAlreadyExists: tags.some((t) => normalizeVersion(t) === nextVersion),
  };
}

/**
 * Synchronize version across all repository manifests, docs, landing page, and changelog bundle.
 * @param {string} targetVersion
 * @param {{
 *   rootDir?: string,
 *   promoteChangelog?: boolean,
 *   releaseDate?: string,
 *   commitMessages?: string[],
 *   dryRun?: boolean
 * }} [options]
 */
export function syncProjectVersionFiles(targetVersion, options = {}) {
  const rootDir = options.rootDir || ROOT_DIR;
  const version = normalizeVersion(targetVersion);
  if (!parseSemver(version)) {
    throw new Error(`Invalid SemVer version "${targetVersion}". Expected X.Y.Z.`);
  }

  const releaseDate = options.releaseDate || new Date().toISOString().slice(0, 10);
  const promoteChangelog = options.promoteChangelog !== false;
  const dryRun = Boolean(options.dryRun);
  const updatedFiles = [];

  // 1. package.json & package-lock.json
  for (const rel of ['package.json', 'package-lock.json']) {
    const filePath = path.join(rootDir, rel);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);
    let changed = false;
    if (data.version !== version) {
      data.version = version;
      changed = true;
    }
    if (data.packages && data.packages[''] && data.packages[''].version !== version) {
      data.packages[''].version = version;
      changed = true;
    }
    if (changed) {
      if (!dryRun) {
        fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
      }
      updatedFiles.push(rel);
    }
  }

  // 2. app.json
  const appJsonPath = path.join(rootDir, 'app.json');
  if (fs.existsSync(appJsonPath)) {
    const appCfg = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
    if (appCfg.expo && appCfg.expo.version !== version) {
      appCfg.expo.version = version;
      if (!dryRun) {
        fs.writeFileSync(appJsonPath, `${JSON.stringify(appCfg, null, 2)}\n`, 'utf8');
      }
      updatedFiles.push('app.json');
    }
  }

  // 3. README.md
  const readmePath = path.join(rootDir, 'README.md');
  if (fs.existsSync(readmePath)) {
    const readmeOld = fs.readFileSync(readmePath, 'utf8');
    const readmeNew = updateReadmeVersion(readmeOld, version);
    if (readmeNew !== readmeOld) {
      if (!dryRun) {
        fs.writeFileSync(readmePath, readmeNew, 'utf8');
      }
      updatedFiles.push('README.md');
    }
  }

  // 4. landing/src/app/page.tsx
  const landingPath = path.join(rootDir, 'landing', 'src', 'app', 'page.tsx');
  if (fs.existsSync(landingPath)) {
    const landingOld = fs.readFileSync(landingPath, 'utf8');
    const landingNew = updateLandingPageVersion(landingOld, version);
    if (landingNew !== landingOld) {
      if (!dryRun) {
        fs.writeFileSync(landingPath, landingNew, 'utf8');
      }
      updatedFiles.push('landing/src/app/page.tsx');
    }
  }

  // 5. CHANGELOG.md
  const changelogPath = path.join(rootDir, 'CHANGELOG.md');
  if (promoteChangelog && fs.existsSync(changelogPath)) {
    const oldChangelog = fs.readFileSync(changelogPath, 'utf8');
    const parsed = parseChangelog(oldChangelog);
    const alreadyHasVersion = parsed.sections.some((s) => s.version === version);
    if (!alreadyHasVersion) {
      const generatedNotes = buildChangelogEntriesFromCommits(options.commitMessages || []);
      const prepared = injectAutoChangelogEntries(oldChangelog, generatedNotes);
      const promoted = promoteUnreleased(prepared, version, releaseDate);
      if (promoted !== oldChangelog) {
        if (!dryRun) {
          fs.writeFileSync(changelogPath, promoted, 'utf8');
        }
        updatedFiles.push('CHANGELOG.md');
      }
    }
  }

  // 6. src/data/changelogData.ts
  if (!dryRun && fs.existsSync(changelogPath) && fs.existsSync(path.join(rootDir, 'package.json'))) {
    const outPath = path.join(rootDir, 'src', 'data', 'changelogData.ts');
    const prevBundled = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
    syncAppChangelog({
      changelogPath,
      packageJsonPath: path.join(rootDir, 'package.json'),
      outPath,
    });
    const nextBundled = fs.readFileSync(outPath, 'utf8');
    if (nextBundled !== prevBundled) {
      updatedFiles.push('src/data/changelogData.ts');
    }
  }

  return { version, updatedFiles };
}

/**
 * Verify that all versioned project files, CHANGELOG.md, and bundled data are synchronized.
 * @param {string} [rootDir]
 * @returns {{ valid: boolean, version: string | null, errors: string[] }}
 */
export function verifyVersionConsistency(rootDir = ROOT_DIR) {
  const errors = [];
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return { valid: false, version: null, errors: ['Missing package.json'] };
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = normalizeVersion(pkg.version);
  if (!parseSemver(version)) {
    errors.push(`package.json version "${pkg.version}" is not valid SemVer.`);
  }

  const lockPath = path.join(rootDir, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (normalizeVersion(lock.version) !== version) {
      errors.push(`package-lock.json version (${lock.version}) does not match package.json (${version}).`);
    }
    if (lock.packages?.[''] && normalizeVersion(lock.packages[''].version) !== version) {
      errors.push(
        `package-lock.json packages[""].version (${lock.packages[''].version}) does not match package.json (${version}).`
      );
    }
  }

  const appJsonPath = path.join(rootDir, 'app.json');
  if (fs.existsSync(appJsonPath)) {
    const appCfg = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
    if (normalizeVersion(appCfg.expo?.version) !== version) {
      errors.push(`app.json expo.version (${appCfg.expo?.version}) does not match package.json (${version}).`);
    }
  }

  const readmePath = path.join(rootDir, 'README.md');
  if (fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, 'utf8');
    if (!readme.includes(`DevVault-Setup-${version}.exe`)) {
      errors.push(`README.md download links do not reference DevVault-Setup-${version}.exe.`);
    }
  }

  const landingPath = path.join(rootDir, 'landing', 'src', 'app', 'page.tsx');
  if (fs.existsSync(landingPath)) {
    const landing = fs.readFileSync(landingPath, 'utf8');
    if (!landing.includes(`DEFAULT_VERSION = "${version}"`) && !landing.includes(`DEFAULT_VERSION = '${version}'`)) {
      errors.push(`landing/src/app/page.tsx DEFAULT_VERSION does not match ${version}.`);
    }
  }

  const changelogPath = path.join(rootDir, 'CHANGELOG.md');
  if (fs.existsSync(changelogPath)) {
    const changelog = fs.readFileSync(changelogPath, 'utf8');
    const chValidation = validateChangelog(changelog);
    if (!chValidation.valid) {
      errors.push(...chValidation.errors.map((e) => `CHANGELOG.md: ${e}`));
    }
    if (!chValidation.sections.some((s) => s.version === version)) {
      errors.push(`CHANGELOG.md does not contain a section for version "[${version}]".`);
    }
  }

  const bundledPath = path.join(rootDir, 'src', 'data', 'changelogData.ts');
  if (fs.existsSync(bundledPath)) {
    const bundled = fs.readFileSync(bundledPath, 'utf8');
    if (!bundled.includes(`export const BUNDLED_APP_VERSION = "${version}"`)) {
      errors.push(`src/data/changelogData.ts BUNDLED_APP_VERSION does not match ${version}.`);
    }
  }

  return {
    valid: errors.length === 0,
    version,
    errors,
  };
}

function parseCliArgs(argv) {
  const positional = [];
  const flags = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }

  return { positional, flags };
}

function printUsage() {
  console.log(`Usage: node scripts/version.mjs <command> [options]

Commands:
  check [--base <ref>] [--override <major|minor|patch>] [--json] [--github-output <file>]
        Inspect current version vs base branch & git tags, and calculate next version.
  bump [auto|patch|minor|major|X.Y.Z] [--base <ref>] [--date YYYY-MM-DD] [--dry-run] [--commit] [--no-changelog]
        Bump version across package.json, package-lock.json, app.json, README.md,
        landing/src/app/page.tsx, CHANGELOG.md, and src/data/changelogData.ts.
  sync [--promote-changelog] [--date YYYY-MM-DD] [--dry-run]
        Sync all versioned files to match package.json.
  verify
        Verify all versioned files and CHANGELOG.md are synchronized.
`);
}

function writeGithubOutput(filePath, values) {
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v === null || v === undefined ? '' : String(v)}`);
  fs.appendFileSync(filePath, `${lines.join('\n')}\n`, 'utf8');
}

function runCli() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const [command, ...rest] = positional;

  if (!command || flags.help) {
    printUsage();
    process.exit(command ? 0 : 1);
  }

  if (command === 'check') {
    const state = inspectVersionState({
      baseRef: flags.base ? String(flags.base) : undefined,
      overrideBump: flags.override ? String(flags.override) : null,
    });

    if (flags['github-output']) {
      writeGithubOutput(path.resolve(String(flags['github-output'])), {
        current_version: state.currentVersion,
        baseline_version: state.baselineVersion,
        highest_tag: state.highestTagVersion,
        detected_bump: state.detectedBump,
        effective_bump: state.effectiveBump,
        next_version: state.nextVersion,
        needs_bump: state.needsBump,
        already_ahead: state.alreadyAheadOfBaseline,
        tag_exists: state.tagAlreadyExists,
      });
    }

    if (flags.json) {
      const { commitMessages: _omit, ...summary } = state;
      console.log(JSON.stringify(summary, null, 2));
      return;
    }

    console.log(`Current package.json version : ${state.currentVersion}`);
    console.log(`Highest git tag              : v${state.highestTagVersion}`);
    if (state.baseRef) {
      console.log(`Base branch (${state.baseRef}) : ${state.baseVersion || 'unknown'}`);
    }
    console.log(`Baseline version             : ${state.baselineVersion}`);
    console.log(`Commits analyzed             : ${state.commitCount} (bump: ${state.effectiveBump})`);
    console.log(`Needs version bump           : ${state.needsBump ? `YES -> ${state.nextVersion}` : 'NO (already bumped)'}`);
    return;
  }

  if (command === 'bump') {
    const targetArg = rest[0] || 'auto';
    const state = inspectVersionState({
      baseRef: flags.base ? String(flags.base) : undefined,
    });

    let nextVersion;
    if (targetArg === 'auto') {
      const baseForIncrement =
        compareSemver(state.currentVersion, state.baselineVersion) > 0
          ? state.currentVersion
          : state.baselineVersion;
      const bump = state.detectedBump === 'none' ? 'patch' : state.detectedBump;
      nextVersion = incrementSemver(baseForIncrement, bump);
    } else if (['major', 'minor', 'patch'].includes(targetArg.toLowerCase())) {
      const baseForIncrement = maxSemver([state.currentVersion, state.baselineVersion]);
      nextVersion = incrementSemver(baseForIncrement, targetArg.toLowerCase());
    } else if (parseSemver(targetArg)) {
      nextVersion = normalizeVersion(targetArg);
    } else {
      console.error(`Invalid bump argument "${targetArg}". Expected auto, patch, minor, major, or X.Y.Z.`);
      process.exit(1);
    }

    const dryRun = Boolean(flags['dry-run']);
    const result = syncProjectVersionFiles(nextVersion, {
      promoteChangelog: !flags['no-changelog'],
      releaseDate: flags.date ? String(flags.date) : undefined,
      commitMessages: state.commitMessages,
      dryRun,
    });

    console.log(
      `${dryRun ? '[dry-run] Would bump' : '✔ Bumped'} version to ${result.version} (${result.updatedFiles.length} file(s) ${dryRun ? 'affected' : 'updated'}: ${result.updatedFiles.join(', ') || 'none'})`
    );

    if (!dryRun && flags.commit && result.updatedFiles.length > 0) {
      execFileSync('git', ['add', ...result.updatedFiles], { cwd: ROOT_DIR, stdio: 'inherit' });
      execFileSync('git', ['commit', '-m', `chore(release): prepare v${result.version}`], {
        cwd: ROOT_DIR,
        stdio: 'inherit',
      });
      console.log(`✔ Created release commit: chore(release): prepare v${result.version}`);
    }
    return;
  }

  if (command === 'sync') {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    const state = inspectVersionState();
    const result = syncProjectVersionFiles(pkg.version, {
      promoteChangelog: Boolean(flags['promote-changelog']),
      releaseDate: flags.date ? String(flags.date) : undefined,
      commitMessages: state.commitMessages,
      dryRun: Boolean(flags['dry-run']),
    });
    console.log(
      `✔ Synced version ${result.version} (${result.updatedFiles.length} file(s) updated: ${result.updatedFiles.join(', ') || 'none'})`
    );
    return;
  }

  if (command === 'verify') {
    const check = verifyVersionConsistency(ROOT_DIR);
    if (!check.valid) {
      console.error('Version consistency verification failed:');
      for (const err of check.errors) {
        console.error(`  - ${err}`);
      }
      process.exit(1);
    }
    console.log(`✔ All versioned files and CHANGELOG.md are synchronized at v${check.version}.`);
    return;
  }

  console.error(`Unknown command: ${command}`);
  printUsage();
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runCli();
}
