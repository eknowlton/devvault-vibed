# Changelog

All notable changes to **DevVault** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

See [CONTRIBUTING.md](CONTRIBUTING.md) for commit message conventions, changelog formatting rules, and step-by-step instructions for adding features or cutting releases.

## [Unreleased]

## [1.2.10] - 2026-12-24

### Added
- One-command CLI shell integration (`devvault setup`, `devvault status`, `npm run cli:setup`, `npm run cli:status`) to idempotently install/update/remove shell hooks and `devvault`/`dv`/`dvr`/`dv-capture` helpers across Bash, Zsh, Fish, and PowerShell without requiring manual `npm link`.
- In-app **CLI Tools & Setup** guide modal (`src/components/CliGuideModal.tsx`) accessible from the sidebar (`Sidebar.tsx`) with shell-specific setup commands, one-click copy buttons, capture workflows, and API server status.
- Google Analytics 4 (`G-WN3HQ9N7DV`) direct `gtag.js` integration on the landing page (`landing/src/app/layout.tsx`) with typed event helpers (`landing/src/lib/analytics.ts`) tracking installer downloads, CTA/navigation/footer clicks, snippet copies, playground tab switches, and environment switcher selections.
- `CHANGELOG.md` following Keep a Changelog and Semantic Versioning conventions, populated with project release history.
- `scripts/changelog.mjs` CLI utility to validate changelog formatting, extract release notes for tags, promote `[Unreleased]` entries for new releases, and validate Conventional Commit messages.
- `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `.gitmessage`, and `.githooks/commit-msg` documenting commit conventions and changelog maintenance steps.
- **Delete Preseeded Data** and **Delete All Data** controls (with inline confirmation and re-seed protection) in the **Data & Reset** tab of `BackupModal`, plus an empty-vault state in `App.tsx` and unit tests (`tests/testDataCleanup.mjs`).
- In-app **Changelog & What's New** modal (`src/components/ChangelogModal.tsx`) with a clickable version badge and sidebar/update links (`Sidebar.tsx`, `UpdateModal.tsx`), focusing on the running version's changes while collapsing previous releases by default.
- `npm run changelog:sync` (`scripts/changelog.mjs sync`) to bundle `CHANGELOG.md` and the active package version into `src/data/changelogData.ts` during web/desktop builds.
- Automated `develop` -> `master`/`main` PR versioning and release tagging: `scripts/version.mjs` (`version:check`, `version:bump`, `version:sync`, `version:verify`), `.github/workflows/pr-version-bump.yml`, `.github/workflows/auto-tag-release.yml`, and `.githooks/pre-push`, with `workflow_call` support in `.github/workflows/release.yml`.
- GitHub branch protection enforcement helper `scripts/branch-protection.mjs` (`npm run github:protect`) and `.github/workflows/enforce-branch-protection.yml` to block PR merges into `master`/`main` until `Typecheck & Unit Tests` and `Ensure PR Version Is Updated` pass on the latest commit.

### Changed
- Streamlined the CI/CD deployment pipeline so tests run only on pull requests (`.github/workflows/ci.yml`), removed the redundant PR version-bump bot workflow (`.github/workflows/pr-version-bump.yml`) and duplicate test stage in `.github/workflows/release.yml`, and moved automated version bumping, changelog promotion, tagging, and release creation to `.github/workflows/auto-tag-release.yml` upon merge to `master`/`main`.
- Updated `scripts/branch-protection.mjs` (`DEFAULT_REQUIRED_CHECKS`) so PRs only require `Typecheck & Unit Tests` to pass before merging.
- Updated `.github/workflows/release.yml` to publish the matching `CHANGELOG.md` version section as the GitHub Release description and attach `CHANGELOG.md` as a downloadable release asset.
- Updated feature lists and documentation in `README.md` and the landing page (`landing/src/app/page.tsx`) to highlight app-wide environments, multi-format environment portability, and encrypted team sharing.
- Added a **Changelog** link to the landing page footer (`landing/src/app/page.tsx`).

### Fixed
- Fixed the **Customize Output & Prompt** tab layout in `TerminalEmulatorModal` so the **Expected CLI Output** textarea is no longer overlapped by the save button and scrolls cleanly when content exceeds its visible lines.
- Fixed the **Send Feedback** flow across Electron (`electron/main.mjs`), the in-app sidebar (`Sidebar.tsx`, `FeedbackModal.tsx`), and the landing page (`landing/src/app/page.tsx`) so `mailto:` links work in desktop builds, added Gmail compose and clipboard copy fallbacks, and included `ethan@01a.in` alongside `eknowlton@gmail.com`.

## [1.2.6] - 2026-12-08

### Added
- **Multi-format environment import, export, and conversion** (`EnvironmentPortabilityPanel` and `environmentFormats`) supporting `.env`, Shell (`.sh`), JSON, YAML, TOML, PowerShell (`.ps1`), and DevVault profile/bundle JSON formats with secret redaction and key filtering.
- **Zero-knowledge encrypted team environment sharing** (`EnvironmentTeamSharePanel`, `environmentCrypto`, `environmentShare`) using AES-256-GCM and PBKDF2-SHA256 via `dvshare:v1:` tokens, `.dvshare` files, or the embedded `/api/environments/share` API relay with TTLs and burn-after-read support.
- Test suites for environment format conversion (`tests/testEnvironmentFormats.mjs`) and encrypted team sharing (`tests/testEnvironmentSharing.mjs`).

## [1.1.6] - 2026-12-03

### Added
- Accessible host and network interface discovery for the embedded API server (`server/networkHosts.mjs`, `src/utils/serverHosts.ts`) displayed in `ServerModal`.
- Unit tests for API server accessible host resolution (`tests/testServerHosts.mjs`).

## [1.1.5] - 2026-12-03

### Added
- Isolated Microsoft Store AppX packaging (`npm run build:win:store`), Store tile assets under `build/appx/`, and optional `publish-msstore` job in `.github/workflows/release.yml`.
- Additional social media export verification coverage in `tests/testSocialMediaExport.mjs`.

### Fixed
- Guarded `electron-updater` in `electron/main.mjs` when running inside Microsoft Store (`process.windowsStore`).

## [1.1.1] - 2026-12-03

### Added
- In-app desktop auto-updater powered by `electron-updater` with a dedicated **App Updates** modal (`src/components/UpdateModal.tsx`), sidebar update trigger, download progress tracking, and restart-to-install flow.
- `latest.yml` and `latest-linux.yml` updater metadata verification and upload in `.github/workflows/release.yml`.

## [1.0.25] - 2026-12-03

### Fixed
- Refined template parameter parsing, terminal comment rendering, and social card formatting in `TerminalEmulatorModal`, `CodeSnippetCardModal`, and `SnippetCard`.

## [1.0.21] - 2026-12-03

### Added
- Feedback buttons in the app sidebar (`src/components/Sidebar.tsx`) and landing page (`landing/src/app/page.tsx`).

## [1.0.20] - 2026-12-03

### Added
- Social media export pipeline (`src/utils/socialMediaExporter.ts`, `src/utils/socialShareFormatter.ts`) and verification suite (`tests/testSocialMediaExport.mjs`).
- Landing page enhancements in `landing/src/app/page.tsx`.

## [1.0.11] - 2026-12-03

### Fixed
- Synced `package.json`, `package-lock.json`, and `app.json` release versions automatically from Git tags in `.github/workflows/release.yml`.
- Resolved live installer download URLs across `README.md` and the landing page, and switched release asset uploads to sequential `gh release upload` retries.

## [1.0.10] - 2026-12-03

### Added
- Windows NSIS installer configuration, Start Menu/Desktop shortcuts, multi-resolution `assets/icon.ico` and updated icon assets, plus direct release download links on the landing page.

## [1.0.5] - 2026-12-03

### Fixed
- Resolved Windows Electron bundle loading via a custom protocol handler (`electron/bundleProtocol.mjs`) and updated Electron window configuration tests.

## [1.0.4] - 2026-11-30

### Added
- Next.js landing page subproject in `landing/` configured for Cloudflare Pages (`dv.01a.in`) with GitHub Releases download links.
- Frameless Electron desktop window with dark theme decorations, hidden application menu, drag regions, pointer cursor styles, and in-app window/resize controls (`WindowHeader`, `ResizeHandle`).
- App-wide environment profiles (`Development`, `Staging`, `Production`, and custom profiles) with live `{{PARAM}}` template resolution.
- `AI_TOOLING.md` execution and tooling reference guide.

### Changed
- Standardized `.github/workflows/release.yml` on Node.js 26 targeting Windows (`windows-latest`) and Linux (`ubuntu-latest`) distributables, and added `tests/testReleaseWorkflowConfig.mjs`.

### Fixed
- Resolved embedded API server startup failure in packaged Linux Electron builds.

## [1.0.0] - 2026-10-01

### Added
- Initial **DevVault** multiplatform CLI, recipe, and code snippet notebook built with Expo / React Native and Electron desktop packaging.
- Multi-token relevance search engine, `{{PARAM}}` / `{{PARAM:default}}` interactive template filler, and zero-dependency syntax highlighting for Bash, TypeScript/JS, Python, SQL, and Dockerfile.
- Interactive terminal emulator (commands only) with customizable machine prompt, expected stdout/stderr playback, comment lines, and Unicode/Markdown/SVG social sharing cards.
- Embedded zero-dependency Node.js REST API server (`/api/commands`, `/api/recipes`, `/api/snippets`, `/api/raw/:id`) with public/private visibility controls and peer vault importer with deduplication.
- Zero-dependency ESM test runner (`tests/runAllTests.mjs`) and GitHub Actions CI/CD workflows (`.github/workflows/ci.yml`, `.github/workflows/release.yml`).

[Unreleased]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.10...HEAD
[1.2.10]: https://github.com/eknowlton/devvault-vibed/compare/v1.2.6...v1.2.10
[1.2.6]: https://github.com/eknowlton/devvault-vibed/compare/v1.1.6...v1.2.6
[1.1.6]: https://github.com/eknowlton/devvault-vibed/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/eknowlton/devvault-vibed/compare/v1.1.1...v1.1.5
[1.1.1]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.25...v1.1.1
[1.0.25]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.21...v1.0.25
[1.0.21]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.20...v1.0.21
[1.0.20]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.11...v1.0.20
[1.0.11]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.10...v1.0.11
[1.0.10]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.5...v1.0.10
[1.0.5]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.4...v1.0.5
[1.0.4]: https://github.com/eknowlton/devvault-vibed/compare/v1.0.0...v1.0.4
[1.0.0]: https://github.com/eknowlton/devvault-vibed/releases/tag/v1.0.0
