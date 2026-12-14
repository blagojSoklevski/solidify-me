# Contributing to solidify-me

Thanks for helping. This project is **alpha** — small, focused PRs are easiest to review.

## Development setup

```bash
git clone https://github.com/blagojSoklevski/solidify-me.git
cd solidify-me
npm install
npm run build
npm test
npm run lint
```

Requirements: **Node.js 20+**.

## Monorepo layout

| Path | Package |
|------|---------|
| `packages/core` | Scanner, rules, verifier, parity |
| `packages/cli` | `solidify-me` CLI (+ bundled Solid 2.0 template) |
| `packages/mcp` | MCP server (stdio + Streamable HTTP) |
| `templates/solid2-vite-tailwind` | Canonical Solid 2.0 starter (synced into the CLI on build) |
| `fixtures/react-counter` | Tiny React tree for Quick Start / golden-path tests |

## Workflow

1. Create a branch from `main`
2. Make changes with tests where practical
3. Run `npm run build && npm test && npm run lint && npm run typecheck`
4. Open a PR with a short summary of *why*

## Coding notes

- Prefer honest alpha language in docs (“ordered + verified”, not “deterministic migration”)
- CLI banners must stay **TTY-only** — never print art on MCP stdio or `--json` paths
- Keep Solid **2.0** rules accurate; when upstream skills change, update traps/docs together
- Do not commit secrets (`.env`, API keys)

## Reporting bugs

Use [GitHub Issues](https://github.com/blagojSoklevski/solidify-me/issues) with:

- Command / MCP tool invoked
- Node version
- Minimal reproduction (the `fixtures/react-counter` tree is a good base)

## License

By contributing, you agree your contributions are licensed under the MIT License.
