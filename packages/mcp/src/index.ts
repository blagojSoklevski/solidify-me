#!/usr/bin/env node
/**
 * solidify-me MCP server
 *
 * Transports:
 *   stdio (default)     — Cursor / Claude Code local integrations
 *   --http              — Streamable HTTP on http://127.0.0.1:3847/mcp
 *   --http --stateful   — session-aware Streamable HTTP
 *
 * Tools: scan_react_tree, get_solid_rules, verify_solid_file, run_parity_check
 */
import { pathToFileURL } from "node:url";
import { mcpHandlers } from "./handlers.js";
import { startHttpServer } from "./http.js";
import { createSolidifyMcpServer, MCP_TOOL_NAMES } from "./server.js";
import { startStdioServer } from "./stdio.js";

export {
  createSolidifyMcpServer,
  MCP_TOOL_NAMES,
  SERVER_NAME,
  SERVER_VERSION,
} from "./server.js";
export { mcpHandlers } from "./handlers.js";
export {
  ScanReactTreeInputSchema,
  GetSolidRulesInputSchema,
  VerifySolidFileInputSchema,
  RunParityCheckInputSchema,
} from "./schemas.js";
export type { McpToolName } from "./schemas.js";
export { startStdioServer } from "./stdio.js";
export { startHttpServer } from "./http.js";

function printHelp(): void {
  console.log(`solidify-me MCP server

Usage:
  solidify-me-mcp                 Start over stdio (default)
  solidify-me-mcp --http          Streamable HTTP (stateless)
  solidify-me-mcp --http --stateful
  solidify-me-mcp --list-tools

Options:
  --host <host>     HTTP bind host (default 127.0.0.1)
  --port <port>     HTTP port (default 3847)
  --path <path>     MCP endpoint path (default /mcp)
  -h, --help        Show help

Tools:
  ${MCP_TOOL_NAMES.join("\n  ")}
`);
}

function parseArgs(argv: string[]) {
  const flags = new Set(argv);
  const getOpt = (name: string): string | undefined => {
    const idx = argv.indexOf(name);
    if (idx >= 0 && argv[idx + 1] && !argv[idx + 1]!.startsWith("-")) {
      return argv[idx + 1];
    }
    return undefined;
  };

  return {
    help: flags.has("-h") || flags.has("--help"),
    listTools: flags.has("--list-tools"),
    http: flags.has("--http"),
    stateful: flags.has("--stateful"),
    host: getOpt("--host") ?? "127.0.0.1",
    port: Number(getOpt("--port") ?? "3847"),
    path: getOpt("--path") ?? "/mcp",
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const opts = parseArgs(argv);

  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.listTools) {
    console.log(
      JSON.stringify(
        { tools: MCP_TOOL_NAMES, handlers: Object.keys(mcpHandlers) },
        null,
        2,
      ),
    );
    return;
  }

  if (opts.http) {
    const { close } = await startHttpServer({
      host: opts.host,
      port: opts.port,
      path: opts.path,
      stateful: opts.stateful,
    });

    const shutdown = async () => {
      await close();
      process.exit(0);
    };
    process.on("SIGINT", () => void shutdown());
    process.on("SIGTERM", () => void shutdown());
    return;
  }

  void createSolidifyMcpServer;
  await startStdioServer();
}

const isDirect =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]!).href;

if (isDirect) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  });
}
