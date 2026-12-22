# Contributing to DevVault

Thank you for contributing to **DevVault**! This guide covers the **commit message format**, **`CHANGELOG.md` format**, **checklist for adding features or fixes**, and **release process**.

---

## 1. Commit Message Format (Conventional Commits)

All commits should follow the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) specification:

```text
<type>[optional (scope)][optional !]: <description>

[optional body]

[optional footer(s)]
```

### Allowed Commit Types & Changelog Mapping

| Commit Type | When to Use | `CHANGELOG.md` Section | SemVer Bump |
| :--- | :--- | :--- | :--- |
| `feat` | A new user-facing feature or capability | `### Added` | `MINOR` (`0.x.0`) |
| `fix` | A bug fix | `### Fixed` | `PATCH` (`0.0.x`) |
| `perf` | Performance improvement | `### Changed` | `PATCH` (`0.0.x`) |
| `security` | Security hardening or vulnerability fix | `### Security` | `PATCH` (`0.0.x`) |
| `refactor` | Internal restructuring without behavior change | `### Changed` (if notable) | None |
| `docs` | Documentation-only changes | `### Changed` (if notable) | None |
| `style` | Formatting or visual styling without logic change | `### Changed` (if notable) | None |
| `test` | Adding or updating tests | — | None |
| `build` | Build system, packaging, or dependency updates | `### Changed` (if notable) | None |
| `ci` | GitHub Actions / CI workflow updates | — | None |
| `chore` | Maintenance tasks or release prep | — | None |
| `revert` | Reverting a previous commit or feature | `### Removed` | `PATCH` |

### Breaking Changes
Add `!` before the colon (e.g. `feat(api)!: change /api/commands response envelope`) **and/or** include a `BREAKING CHANGE: <details>` footer. Breaking changes trigger a `MAJOR` (`x.0.0`) version bump and must be clearly documented in `CHANGELOG.md`.

### Examples

```text
feat(env): add encrypted .dvshare file export and burn-after-read relay
fix(electron): resolve embedded API server startup in packaged Linux AppImage
docs(changelog): document commit conventions and release workflow
ci(release): attach CHANGELOG.md and extract release notes per tag
```

### Optional Local Commit Template & Validation Hook

You can validate any commit message manually:
```bash
npm run commit:check -- "feat(search): support regex tag filters"
```

To enable the repository's commit template and automatic `commit-msg` validation hook locally:
```bash
git config commit.template .gitmessage
git config core.hooksPath .githooks
```

---

## 2. Changelog Format (`CHANGELOG.md`)

`CHANGELOG.md` follows [Keep a Changelog v1.1.0](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

### Structure Rules

1. Keep `## [Unreleased]` at the very top of `CHANGELOG.md` (right below the intro paragraph).
2. Group user-facing changes under standard Keep a Changelog subsections:
   - `### Added` — new features
   - `### Changed` — changes in existing functionality
   - `### Deprecated` — soon-to-be removed features
   - `### Removed` — removed features
   - `### Fixed` — bug fixes
   - `### Security` — security-related improvements or vulnerability fixes
3. Released versions use ISO 8601 dates: `## [1.3.0] - 2026-12-15`.
4. Maintain comparison links at the bottom of `CHANGELOG.md`:
   ```markdown
   [Unreleased]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.6...HEAD
   [1.2.6]: https://github.com/eknowlton/devvault-vibed/compare/v1.1.6...v1.2.6
   ```

Validate `CHANGELOG.md` at any time with:
```bash
npm run changelog:validate
```

---

## 3. Branching & Checklist for Adding Features or Changes

DevVault uses a **`develop` -> `master`/`main`** workflow so versions are only bumped right before merging into `master`/`main`:

1. **Work on `develop`** (or branch off `develop`, e.g. `feat/my-feature` or `fix/issue-name`, and merge back into `develop`). Do **not** bump `package.json` during normal feature commits on `develop`.
2. **Implement your changes** and add/update tests in `tests/`.
3. **Update `CHANGELOG.md`** under `## [Unreleased]` in the appropriate subsection (`### Added`, `### Changed`, `### Fixed`, etc.) with concise, user-facing bullet points. *(If `[Unreleased]` is left empty, the PR version-bump action will populate it from your Conventional Commits.)*
4. **Commit using Conventional Commits** (e.g. `feat(ui): ...` or `fix(api): ...`).
5. **Run verification**:
   ```bash
   npm run test:all
   npm run changelog:validate
   ```
6. **Open a Pull Request** from `develop` into `master` (or `main`) using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).

---

## 4. Automated PR Versioning & Cutting a Release

### How PR Versioning & Auto-Tagging Work

1. **Before Merging the PR into `master`/`main` (`.github/workflows/pr-version-bump.yml`)**:
   - When a non-draft PR targeting `master` or `main` is opened or marked ready for review, GitHub Actions runs `node scripts/version.mjs check` against `master`/`main` and existing `v*` git tags.
   - **Automatic bump**: If the PR version is not yet ahead of the latest release, the action calculates the SemVer bump from Conventional Commits (`feat` -> minor, `fix`/`perf`/`security` -> patch, `!`/`BREAKING CHANGE` -> major; overrideable via `bump:major`, `bump:minor`, or `bump:patch` PR labels), updates `package.json`, `package-lock.json`, `app.json`, `README.md`, `landing/src/app/page.tsx`, `CHANGELOG.md`, and `src/data/changelogData.ts`, verifies tests, and pushes `chore(release): prepare vX.Y.Z` to the PR branch.
   - **Manual bump option**: If you prefer to set the version yourself as the last commit on the PR before merging, run:
     ```bash
     npm run version:bump -- auto --commit   # or pass patch | minor | major | 1.3.0
     git push
     ```
     When the PR already has a version ahead of the baseline, the PR workflow skips bumping and verifies all files are in sync. Add the `skip-version-bump` label on a PR to bypass automatic bumping altogether.

2. **On Merge into `master`/`main` (`.github/workflows/auto-tag-release.yml` & `.github/workflows/release.yml`)**:
   - Pushing/merging to `master` or `main` triggers `auto-tag-release.yml`, which reads `package.json`'s version, creates and pushes the annotated tag `vX.Y.Z` (if it does not already exist and is ahead of previous tags), and runs `.github/workflows/release.yml` to build Windows/Linux installers and publish the GitHub Release using `CHANGELOG.md` notes.
   - *(Optional)* Configure a `RELEASE_TOKEN` repository secret (PAT) if you want automated PR version-bump commits to also re-trigger native `ci.yml` check runs on the bumped commit.

3. **Preventing Merges Until All PR Workflows Pass (Branch Protection)**:
   - Require **`Typecheck & Unit Tests`** (`.github/workflows/ci.yml`) and **`Ensure PR Version Is Updated`** (`.github/workflows/pr-version-bump.yml`) with **Require branches to be up to date before merging** (`strict: true`) on `master`/`main`.
   - Apply this automatically via either:
     - Local CLI (with an admin `GH_TOKEN` / `RELEASE_TOKEN`):
       ```bash
       GH_TOKEN=<your-pat> npm run github:protect -- apply
       ```
     - Or run the **Enforce Branch Protection** GitHub Action (`.github/workflows/enforce-branch-protection.yml` via `workflow_dispatch`, requires a `BRANCH_ADMIN_TOKEN` or `RELEASE_TOKEN` secret with `Administration: Read and write`).
     - Preview the exact GitHub payload and `gh api` command anytime with `npm run github:protect -- print`.

### Manual Release Checklist (Alternative)

If you ever need to cut a release manually without the PR workflow:

1. **Update version across all files and promote `[Unreleased]` in `CHANGELOG.md`**:
   ```bash
   npm run version:bump -- 1.3.0
   ```
   *(Or use `npm run changelog:release -- 1.3.0` to promote `CHANGELOG.md` alone, followed by `npm run version:sync`.)*
2. **Verify extracted release notes and file consistency**:
   ```bash
   npm run changelog:extract -- v1.3.0
   npm run changelog:validate
   npm run version:verify
   ```
3. **Run all tests**:
   ```bash
   npm run test:all
   ```
4. **Commit, tag, and push**:
   ```bash
   git add CHANGELOG.md package.json package-lock.json app.json README.md landing/src/app/page.tsx src/data/changelogData.ts
   git commit -m "chore(release): prepare v1.3.0"
   git tag -a v1.3.0 -m "Release v1.3.0"
   git push origin master
   git push origin v1.3.0
   ```
