import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  handleGetSolidRules,
  handleRunParityCheck,
  handleScanReactTree,
  handleVerifySolidFile,
} from "./handlers.js";
import {
  GetSolidRulesInputSchema,
  MCP_TOOL_NAMES,
  RunParityCheckInputSchema,
  ScanReactTreeInputSchema,
  VerifySolidFileInputSchema,
} from "./schemas.js";

const SERVER_NAME = "solidify-me";
const SERVER_VERSION = "0.1.0";

function textResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text:
          typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: message }, null, 2),
      },
    ],
  };
}

/** Create a configured MCP server with solidify-me migration tools. */
export function createSolidifyMcpServer(): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  server.registerTool(
    "scan_react_tree",
    {
      title: "Scan React tree",
      description:
        "Build a bottom-up migration order for a React+TS source tree using ts-morph. Returns a topological table and JSON manifest (depth 0 = leaves).",
      inputSchema: ScanReactTreeInputSchema.shape,
    },
    async (args) => {
      try {
        const input = ScanReactTreeInputSchema.parse(args);
        return textResult(handleScanReactTree(input));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_solid_rules",
    {
      title: "Get Solid 2.0 rules",
      description:
        "Return enforced Solid 2.0 migration rules, optionally merging official skills from node_modules/solid-js/skills and @solidjs/diagnostics.",
      inputSchema: GetSolidRulesInputSchema.shape,
    },
    async (args) => {
      try {
        const input = GetSolidRulesInputSchema.parse(args ?? {});
        return textResult(handleGetSolidRules(input));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "verify_solid_file",
    {
      title: "Verify Solid project/file",
      description:
        "Run tsc, eslint (v2-strict), Solid 1.x trap scans, and optional Playwright /__solid/diagnostics. Returns structured errors and reactivity fix guides.",
      inputSchema: VerifySolidFileInputSchema.shape,
    },
    async (args) => {
      try {
        const input = VerifySolidFileInputSchema.parse(args);
        return textResult(await handleVerifySolidFile(input));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "run_parity_check",
    {
      title: "Run visual/DOM parity check",
      description:
        "Compare React vs Solid apps with Playwright screenshots and DOM snapshots. Requires the optional playwright peer dependency.",
      inputSchema: RunParityCheckInputSchema.shape,
    },
    async (args) => {
      try {
        const input = RunParityCheckInputSchema.parse(args);
        return textResult(await handleRunParityCheck(input));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}

export { MCP_TOOL_NAMES, SERVER_NAME, SERVER_VERSION };
