# solidify-me

**Deterministic AI agent harness + MCP server for migrating React + TypeScript + Vite UIs to Solid 2.0.**

Unlike passive prompt skills or regex codemods, `solidify-me` stops LLMs from hallucinating Solid 1.x APIs or breaking fine-grained reactivity by combining AST-ordered migration, official Solid 2.0 skill injection, and multi-layer verification gates.

## Architecture

```text
React src/ ──► scanner (ts-morph graph + topo sort)
                    │
                    ▼
              migrate leaf → parent (LLM + child prop types)
                    │
                    ▼
         verify: tsc │ eslint v2-strict │ /__solid/diagnostics
                    │
              fail? ─┴─► inject fix guide → retry
                    │
                    ▼
              parity (Playwright screenshots + DOM)
```

| Package | Role |
|---------|------|
| `@solidify-me/core` | Scanner, Solid 2.0 rules/skills loader, verifier, parity |
| `@solidify-me/cli` | `solidify-me` CLI (`scan`, `init-target`, `migrate`, `verify`, `parity`) |
| `@solidify-me/mcp` | MCP tools for Cursor / Claude Code (Phase 3) |
| `templates/solid2-vite-tailwind` | Solid 2.0 + Vite + Tailwind v4 + diagnostics starter |

## Solid 2.0 (not 1.x)

Migrated code and the starter template enforce:

- Imports from `@solidjs/web` (not `solid-js/web`)
- `"jsxImportSource": "@solidjs/web"`
- `createStore` from `solid-js`
- `@solidjs/vite-plugin` (not `vite-plugin-solid`)
- Two-step `createEffect(compute, apply)` — single-arg effects forbidden
- `onSettled` / `onCleanup` instead of `onMount`
- `createMemo(async () => …)` instead of `createResource`
- `<Loading>` / `<Errored>` instead of `<Suspense>` / `<ErrorBoundary>`
- No props destructuring; `merge` / `omit`; `<For keyed={false}>`; `class` not `className`

## Quickstart

```bash
npm install
npm run build
npm test

# Scan a React tree (bottom-up migration order)
npx solidify-me scan ./my-react-app/src

# Scaffold a Solid 2.0 target
npx solidify-me init-target ./my-solid-app

# Migrate with self-healing retries (needs ANTHROPIC_API_KEY or `claude -p`)
npx solidify-me migrate --from ./my-react-app/src --to ./my-solid-app --max-retries 3

# Verify (optionally with runtime diagnostics)
npx solidify-me verify ./my-solid-app --runtime-url http://localhost:5173

# Visual / DOM parity
npx solidify-me parity --react-url http://localhost:3000 --solid-url http://localhost:5173
```

Dry-run the migrate loop without an LLM:

```bash
npx solidify-me migrate --from ./src --to ./solid-app --llm dry-run
```

## Verification gates

1. **Static traps** — rejects Solid 1.x patterns in generated source  
2. **`tsc --noEmit`** — with Solid JSX import source  
3. **ESLint** — `eslint-plugin-solid/configs/v2-strict`  
4. **Runtime** — Playwright `POST /__solid/diagnostics` (`begin` / `end`); on `[SOLID_*]` codes, inject the matching section from `reactivity-diagnostics/SKILL.md` into the retry prompt  
5. **Parity** — screenshots + DOM/style diffs (Phase 4)

## Roadmap / benchmark

| Phase | Status | Capability |
|-------|--------|------------|
| 1 | Done | Core scanner, rules, CLI migrate/verify loop |
| 2 | Done | `/__solid/diagnostics` Playwright gate + fix-guide injection |
| 3 | Stub | MCP server (`scan_react_tree`, `get_solid_rules`, `verify_solid_file`) |
| 4 | Partial | Playwright parity CLI (`parity`) |

## Monorepo scripts

```bash
npm run build      # build all workspaces
npm run typecheck  # project references
npm test           # Vitest
```

## License

MIT
