## Summary

<!-- Describe what this PR changes and why. -->

## Type of Change

- [ ] `feat` — New feature (`CHANGELOG.md` -> `### Added`)
- [ ] `fix` — Bug fix (`CHANGELOG.md` -> `### Fixed`)
- [ ] `perf` / `refactor` / `style` — Improvement (`CHANGELOG.md` -> `### Changed`)
- [ ] `security` — Security fix (`CHANGELOG.md` -> `### Security`)
- [ ] `docs` / `test` / `ci` / `build` / `chore` — Docs, tests, or tooling

## Checklist

- [ ] Commits / PR title follow Conventional Commits (`<type>(<scope>): <description>`)
- [ ] `CHANGELOG.md` updated under `## [Unreleased]` (for user-facing or notable changes)
- [ ] Added or updated tests in `tests/`
- [ ] `npm run test:all` passes locally
- [ ] `npm run changelog:validate` passes locally
- [ ] Version bump handled (either automatically by `PR Version Bump` action, manually via `npm run version:bump -- auto --commit`, or labeled `skip-version-bump`)
