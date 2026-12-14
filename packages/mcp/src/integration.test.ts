import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startHttpServer } from "./http.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_ENTRY = path.resolve(__dirname, "../dist/index.js");

function makeReactFixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "solidify-mcp-int-"));
  const src = path.join(root, "src");
  fs.mkdirSync(path.join(src, "components"), { recursive: true });
  fs.writeFileSync(
    path.join(src, "components", "Button.tsx"),
    `import { useState } from "react";
export function Button() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
`,
  );
  fs.writeFileSync(
    path.join(src, "App.tsx"),
    `import { Button } from "./components/Button";
export function App() {
  return <div><Button /></div>;
}
`,
  );
  return src;
}

function textFromToolResult(result: {
  content: Array<{ type: string; text?: string }>;
}): unknown {
  const text = result.content
    .filter((c) => c.type === "text" && c.text)
    .map((c) => c.text!)
    .join("\n");
  return JSON.parse(text) as unknown;
}

describe("MCP stdio integration", () => {
  it(
    "lists tools and calls scan_react_tree + get_solid_rules",
    async () => {
      expect(fs.existsSync(MCP_ENTRY)).toBe(true);

      const transport = new StdioClientTransport({
        command: "node",
        args: [MCP_ENTRY],
      });
      const client = new Client({ name: "solidify-test", version: "0.0.1" });
      await client.connect(transport);

      try {
        const { tools } = await client.listTools();
        const names = tools.map((t) => t.name).sort();
        expect(names).toEqual(
          [
            "get_solid_rules",
            "run_parity_check",
            "scan_react_tree",
            "verify_solid_file",
          ].sort(),
        );

        const src = makeReactFixture();
        const scan = await client.callTool({
          name: "scan_react_tree",
          arguments: { reactSrcDir: src },
        });
        expect(scan.isError).toBeFalsy();
        const scanData = textFromToolResult(
          scan as { content: Array<{ type: string; text?: string }> },
        ) as { fileCount: number; table: string };
        expect(scanData.fileCount).toBe(2);
        expect(scanData.table).toContain("Button.tsx");

        const rules = await client.callTool({
          name: "get_solid_rules",
          arguments: { includeBuiltinOnly: true },
        });
        expect(rules.isError).toBeFalsy();
        const rulesData = textFromToolResult(
          rules as { content: Array<{ type: string; text?: string }> },
        ) as { combined: string };
        expect(rulesData.combined).toContain("@solidjs/web");
        expect(rulesData.combined).toContain("onSettled");
      } finally {
        await client.close();
      }
    },
    30_000,
  );
});

describe("MCP Streamable HTTP integration", () => {
  let closeHttp: (() => Promise<void>) | undefined;
  let mcpUrl: string;

  beforeAll(async () => {
    const started = await startHttpServer({
      host: "127.0.0.1",
      port: 0, // may not be supported — fallback below
      path: "/mcp",
      stateful: false,
    });
    // express listen(0) needs port 0 support — our API uses fixed default.
    // If port 0 wasn't applied, parse from url.
    closeHttp = started.close;
    mcpUrl = started.url;
  }, 15_000);

  afterAll(async () => {
    await closeHttp?.();
  });

  it(
    "lists tools over Streamable HTTP",
    async () => {
      const transport = new StreamableHTTPClientTransport(new URL(mcpUrl));
      const client = new Client({ name: "solidify-http-test", version: "0.0.1" });
      await client.connect(transport);
      try {
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name)).toContain("scan_react_tree");
        expect(tools.map((t) => t.name)).toContain("verify_solid_file");

        const rules = await client.callTool({
          name: "get_solid_rules",
          arguments: {},
        });
        expect(rules.isError).toBeFalsy();
      } finally {
        await client.close();
      }
    },
    30_000,
  );
});
