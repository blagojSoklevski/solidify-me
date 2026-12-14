# solidify-me

[![CI](./docs/assets/badge-ci.svg)](https://github.com/blagojSoklevski/solidify-me/actions/workflows/ci.yml)
[![License: MIT](./docs/assets/badge-license.svg)](./LICENSE)
[![status: alpha](./docs/assets/badge-alpha.svg)](./CHANGELOG.md)
[![node >=20](./docs/assets/badge-node.svg)](./package.json)

**Alpha.** Ordered + verified harness for migrating **React + TypeScript + Vite** UIs to **Solid 2.0** — CLI + MCP — not a one-shot “deterministic rewriter.”

Passive prompts and regex codemods routinely emit Solid 1.x APIs or break fine-grained reactivity. `solidify-me` constrains the model with AST-ordered context, Solid 2.0 rules (plus official skill files from the target when present), and a self-healing verify loop. The LLM step is still generative; the **ordering and gates** are what make the process reliable.

<p align="center">
  <img src="./docs/assets/banner.svg" alt="solidify-me cyan-to-green ASCII banner" width="920" />
</p>

<p align="center">
  <img src="./docs/assets/demo.gif" alt="Terminal demo: solidify-me banner then scan fixtures/react-counter" width="720" />
</p>

---

## Why it exists

| Approach | Failure mode | solidify-me |
|----------|--------------|-------------|
| Prompt-only skills | Hallucinates `solid-js/web`, `onMount`, `createResource` | Built-in Solid 2.0 rules + skill files from `node_modules` |
| Regex codemods | Misses graph order; parents migrate before children | Bottom-up `ts-morph` topological migration |
| One-shot LLM edits | Silent type/reactivity regressions | `tsc` → ESLint `v2-strict` → `/__solid/diagnostics` → retry with fix guides |

---

## Quick Start

```bash
git clone https://github.com/blagojSoklevski/solidify-me.git
cd solidify-me
npm install
npm run build
npm test
```

Scan the included fixture (leaf → parent):

```bash
npm run solidify-me -- scan ./fixtures/react-counter
# Button.tsx (depth 0) → App.tsx (depth 1)
```

Scaffold a Solid 2.0 target and dry-run the migrate loop (no API key):

```bash
npm run solidify-me -- init-target ./tmp-solid-app
npm run solidify-me -- migrate \
  --from ./fixtures/react-counter \
  --to ./tmp-solid-app \
  --llm dry-run \
  --max-retries 1
```

> **Dry-run** writes stubs and skips the `tsc`/ESLint verify gate so you can exercise scan → write plumbing without an LLM. For a real migration, use `--llm auto` with `ANTHROPIC_API_KEY` or the Claude Code CLI.

### Install (from this repo)

```bash
npm run solidify-me -- --help
# or, after build:
node ./packages/cli/dist/index.js scan ./fixtures/react-counter
```

Published npm packages (`npx @solidify-me/cli`, etc.) are planned once `0.1.x` is cut; until then, clone + build is the supported path.

---

## Packages

| Package | Description |
|---------|-------------|
| [`@solidify-me/core`](./packages/core) | Scanner, rules/skills loader, verifier, parity engine |
| [`@solidify-me/cli`](./packages/cli) | `solidify-me` CLI (bundles the Solid 2.0 template) |
| [`@solidify-me/mcp`](./packages/mcp) | MCP server (`stdio` + Streamable HTTP) for Cursor and Claude Code |
| [`templates/solid2-vite-tailwind`](./templates/solid2-vite-tailwind) | Solid 2.0 + Vite + Tailwind v4 + diagnostics starter |
| [`fixtures/react-counter`](./fixtures/react-counter) | Tiny React tree for demos and golden-path tests |

```text
React src/
   │
   ▼
scan (dependency graph → topo order)
   │
   ▼
migrate leaf → parent  (+ already-migrated child prop types)
   │
   ▼
verify: traps │ tsc │ eslint v2-strict │ /__solid/diagnostics
   │
   ├─ fail → inject reactivity fix guide → retry
   └─ pass → next file / parity check
```

---

## Requirements

- Node.js **20+**
- Optional: `ANTHROPIC_API_KEY` or Claude Code CLI (`claude -p`) for live migration
- Optional: `playwright` for runtime diagnostics and visual parity

---

## CLI

On an interactive TTY the CLI prints a startup banner (disabled under `CI`, `NO_COLOR`, `SOLIDIFY_NO_BANNER=1`, or `--json`).

```bash
# Bottom-up migration order (table + optional JSON)
npm run solidify-me -- scan ./my-react-app/src
npm run solidify-me -- scan ./my-react-app/src --json -o manifest.json

# Scaffold a Solid 2.0 target from the bundled template
npm run solidify-me -- init-target ./my-solid-app

# Migrate with self-healing retries
npm run solidify-me -- migrate \
  --from ./my-react-app/src \
  --to ./my-solid-app \
  --max-retries 3

# LLM backends: auto | anthropic | claude-cli | dry-run
npm run solidify-me -- migrate --from ./src --to ./solid-app --llm dry-run

# Static (+ optional runtime) verification
npm run solidify-me -- verify ./my-solid-app
npm run solidify-me -- verify ./my-solid-app --runtime-url http://localhost:5173

# Visual / DOM parity (heuristic PNG/DOM compare — not pixel-perfect yet)
npm run solidify-me -- parity \
  --react-url http://localhost:3000 \
  --solid-url http://localhost:5173
```

---

## MCP server

Exposes Zod-validated tools for interactive pair-migration (no CLI banner on stdio):

| Tool | Purpose |
|------|---------|
| `scan_react_tree` | Topological migration order + manifest |
| `get_solid_rules` | Solid 2.0 rules (+ skills from target `node_modules`) |
| `verify_solid_file` | `tsc` / ESLint / traps / optional runtime diagnostics |
| `run_parity_check` | Playwright screenshot + DOM parity |

### stdio (Cursor / Claude Code)

```bash
npm run build
npm run mcp
```

**Cursor** `mcp.json` example:

```json
{
  "mcpServers": {
    "solidify-me": {
      "command": "node",
      "args": ["/absolute/path/to/solidify-me/packages/mcp/dist/index.js"]
    }
  }
}
```

### Streamable HTTP

```bash
npm run mcp:http
# → http://127.0.0.1:3847/mcp
# Health: http://127.0.0.1:3847/health

npm run mcp -- --http --stateful --port 3847
```

---

## Solid 2.0 contract

Target projects and generated code must follow Solid **2.0** APIs (not 1.x):

| Topic | Required |
|-------|----------|
| Renderer imports | `@solidjs/web` (not `solid-js/web`) |
| JSX | `"jsx": "preserve"`, `"jsxImportSource": "@solidjs/web"` |
| Stores | `createStore` from `solid-js` |
| Vite | `@solidjs/vite-plugin` (not `vite-plugin-solid`) |
| Effects | `createEffect(compute, apply)` — single-arg forbidden |
| Lifecycle | `onSettled` / `onCleanup` (not `onMount`) |
| Async | `createMemo(async () => …)` (not `createResource`) |
| Boundaries | `<Loading>` / `<Errored>` (not `<Suspense>` / `<ErrorBoundary>`) |
| Props | No destructuring; prefer `merge` / `omit` |
| Lists | `<For each={…} keyed={false}>` instead of `<Index>` |
| DOM attrs | `class` / `for` (not `className` / `htmlFor`) |

Skills are loaded from the target when present:

- `node_modules/solid-js/skills/solid-2.0/SKILL.md`
- `node_modules/solid-js/skills/CHEATSHEET.md`
- `node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`
- `node_modules/@solidjs/diagnostics/skills/**`

---

## Verification gates

1. **Solid 1.x trap scan** — rejects known legacy patterns in generated source
2. **`tsc --noEmit`** — fail-closed on non-zero exit
3. **ESLint** — `eslint-plugin-solid/configs/v2-strict`
4. **Runtime diagnostics** — Playwright `POST /__solid/diagnostics` (`begin` / `end`); `[SOLID_*]` codes inject the matching section from `reactivity-diagnostics/SKILL.md`
5. **Parity** — desktop/mobile screenshots and DOM structure diffs (byte-level PNG compare today; pixel-perfect diffs still heuristic)

---

## Status

| Phase | Status | Scope |
|-------|--------|-------|
| 1 | Alpha | Core engine + CLI (`scan`, `init-target`, `migrate`, `verify`) |
| 2 | Alpha | Runtime `/__solid/diagnostics` gate + fix-guide injection |
| 3 | Alpha | MCP server (`stdio` + Streamable HTTP) |
| 4 | Partial | Playwright parity CLI; pixel-perfect diffs still heuristic |

---

## Development

```bash
npm run build       # build workspaces (core → cli → mcp); syncs template into CLI
npm run typecheck   # TypeScript project references
npm test            # Vitest (unit + MCP + golden-path)
npm run lint        # ESLint (flat config)
npm run mcp         # stdio MCP server
npm run mcp:http    # Streamable HTTP MCP server
```

See [CONTRIBUTING.md](./CONTRIBUTING.md). Security reports: [SECURITY.md](./SECURITY.md). Releases: [CHANGELOG.md](./CHANGELOG.md).

---

## License

[MIT](./LICENSE)
