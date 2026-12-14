# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 0.1.x (alpha) | Yes — best effort |

This project is early alpha. Treat it as a local developer tool, not a multi-tenant service.

## Reporting a vulnerability

Please **do not** open a public issue for security-sensitive reports.

Email the maintainer via GitHub: [@blagojSoklevski](https://github.com/blagojSoklevski) (use a private vulnerability advisory on the repository when available).

Include:

- Affected package (`@solidify-me/cli`, `core`, or `mcp`)
- Impact (e.g. arbitrary file write, command injection, SSRF via parity URLs)
- Reproduction steps

We aim to acknowledge reports within **7 days**.

## Scope notes

- The MCP HTTP transport binds to `127.0.0.1` by default — do not expose it to untrusted networks without auth in front
- Migration runs shell out to `tsc` / `eslint` / optional `claude` in the target project context — only point it at trusted trees
- Never commit `ANTHROPIC_API_KEY` or other secrets; use environment variables locally
