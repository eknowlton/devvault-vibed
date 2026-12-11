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

## 3. Checklist for Adding Features or Changes

When implementing a feature, fix, or notable change:

1. **Create a branch** from `master` (e.g. `feat/my-feature` or `fix/issue-name`).
2. **Implement your changes** and add/update tests in `tests/`.
3. **Update `CHANGELOG.md`** under `## [Unreleased]` in the appropriate subsection (`### Added`, `### Changed`, `### Fixed`, etc.) with concise, user-facing bullet points.
4. **Commit using Conventional Commits** (e.g. `feat(ui): ...` or `fix(api): ...`).
5. **Run verification**:
   ```bash
   npm run test:all
   npm run changelog:validate
   ```
6. **Open a Pull Request** using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).

---

## 4. Cutting a Release

GitHub Actions (`.github/workflows/release.yml`) automatically uses `CHANGELOG.md` in **both** places when you publish a release:
- **Release Description**: Extracts the `## [X.Y.Z]` section (falling back to `[Unreleased]` if needed) into the GitHub Release body, followed by GitHub's auto-generated commit/PR notes.
- **Release Asset File**: Attaches `CHANGELOG.md` directly to the GitHub Release alongside the Windows and Linux installers.

### Steps to Cut a New Release

1. **Promote `[Unreleased]` to the new version in `CHANGELOG.md`**:
   ```bash
   npm run changelog:release -- 1.3.0
   ```
   *(Optionally pass `--date YYYY-MM-DD`; defaults to today's date.)*
2. **Verify the extracted release notes preview**:
   ```bash
   npm run changelog:extract -- v1.3.0
   npm run changelog:validate
   ```
3. **Sync version numbers (recommended for `README.md` download links & local builds)**:
   - Update `version` in `package.json`, `package-lock.json`, `app.json` (`expo.version`), and download links in `README.md` to match `1.3.0`. *(Note: `release.yml` also syncs `package.json`, `package-lock.json`, and `app.json` automatically from the tag during CI builds.)*
4. **Run all tests**:
   ```bash
   npm run test:all
   ```
5. **Commit, tag, and push**:
   ```bash
   git add CHANGELOG.md package.json package-lock.json app.json README.md
   git commit -m "chore(release): prepare v1.3.0"
   git tag -a v1.3.0 -m "Release v1.3.0"
   git push origin master
   git push origin v1.3.0
   ```
