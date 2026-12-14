# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- TTY-only CLI startup banner (`SOLIDIFY_NO_BANNER=1` / `NO_COLOR` / `CI` disable it)
- README assets: gradient `banner.svg`, animated `demo.gif` terminal walkthrough
- Bundled Solid 2.0 template with `@solidify-me/cli` (`init-target` works from the published package layout)
- `fixtures/react-counter` + golden-path tests (scan → dry-run migrate → trap rules)
- Root ESLint flat config; `npm run lint` works in CI
- `CONTRIBUTING.md`, `SECURITY.md`, and this changelog
- Package metadata (`repository`, `homepage`, `bugs`, `keywords`) for publish readiness

### Changed

- README above-the-fold: shorter pitch, Quick Start first, live GitHub Actions + shields.io badges
- Softened marketing language: ordered + verified harness (alpha), not “deterministic migration”
- `--llm dry-run` skips the `tsc`/ESLint verify gate (stubs are plumbing-only)

## [0.1.0] - 2026-12-14

### Added

- Initial monorepo: `@solidify-me/core`, `@solidify-me/cli`, `@solidify-me/mcp`
- Bottom-up `ts-morph` React tree scan
- Solid 2.0 builtin rules + skill file loading from target `node_modules`
- Migrate loop with Anthropic / Claude CLI / dry-run backends
- Verify gates: Solid 1.x traps, `tsc`, ESLint, optional `/__solid/diagnostics`
- MCP tools over stdio and Streamable HTTP
- Heuristic Playwright parity CLI
