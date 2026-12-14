import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  handleGetSolidRules,
  handleScanReactTree,
  mcpHandlers,
} from "./handlers.js";
import {
  GetSolidRulesInputSchema,
  MCP_TOOL_NAMES,
  RunParityCheckInputSchema,
  ScanReactTreeInputSchema,
  VerifySolidFileInputSchema,
} from "./schemas.js";
import { createSolidifyMcpServer } from "./server.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeReactTree(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "solidify-mcp-"));
  tempDirs.push(root);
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
  return <main><Button /></main>;
}
`,
  );
  return src;
}

describe("Zod schemas", () => {
  it("validates scan_react_tree input", () => {
    const parsed = ScanReactTreeInputSchema.parse({
      reactSrcDir: "/tmp/src",
      include: ["**/*.tsx"],
    });
    expect(parsed.reactSrcDir).toBe("/tmp/src");
    expect(() => ScanReactTreeInputSchema.parse({})).toThrow();
  });

  it("allows empty get_solid_rules input", () => {
    expect(GetSolidRulesInputSchema.parse({})).toEqual({});
  });

  it("requires solidProjectDir for verify", () => {
    expect(() => VerifySolidFileInputSchema.parse({})).toThrow();
    const parsed = VerifySolidFileInputSchema.parse({
      solidProjectDir: "/tmp/solid",
      file: "src/App.tsx",
      runtimeUrl: "http://localhost:5173",
    });
    expect(parsed.runtimeUrl).toBe("http://localhost:5173");
  });

  it("validates parity URLs", () => {
    expect(() =>
      RunParityCheckInputSchema.parse({
        reactUrl: "not-a-url",
        solidUrl: "http://localhost:5173",
      }),
    ).toThrow();
    const parsed = RunParityCheckInputSchema.parse({
      reactUrl: "http://localhost:3000",
      solidUrl: "http://localhost:5173",
      threshold: 0.05,
    });
    expect(parsed.threshold).toBe(0.05);
  });
});

describe("handlers", () => {
  it("scan_react_tree returns ordered manifest", () => {
    const src = makeReactTree();
    const result = handleScanReactTree({ reactSrcDir: src });
    expect(result.fileCount).toBe(2);
    expect(result.table).toContain("components/Button.tsx");
    expect(result.manifest).toHaveProperty("migrationOrder");
    const order = (
      result.manifest as { migrationOrder: Array<{ path: string; depth: number }> }
    ).migrationOrder;
    expect(order[0]?.path).toBe("components/Button.tsx");
    expect(order[0]?.depth).toBe(0);
  });

  it("get_solid_rules returns builtin Solid 2.0 guidance", () => {
    const result = handleGetSolidRules({ includeBuiltinOnly: true });
    expect(result.combined).toContain("@solidjs/web");
    expect(result.combined).toContain("createEffect(computeFn, applyFn)");
    expect(result.skillsAvailable).toBe(false);
  });

  it("exposes all planned tool handlers", () => {
    for (const name of MCP_TOOL_NAMES) {
      expect(mcpHandlers).toHaveProperty(name);
    }
  });
});

describe("createSolidifyMcpServer", () => {
  it("constructs a server instance", () => {
    const server = createSolidifyMcpServer();
    expect(server).toBeTruthy();
  });
});
