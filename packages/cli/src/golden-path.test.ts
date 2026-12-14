import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  findSolid1xTraps,
  getSolidRules,
  scanReactTree,
} from "@solidify-me/core";
import { runMigration } from "./runner.js";
import { resolveTemplateDir } from "./template.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const fixtureDir = path.join(repoRoot, "fixtures/react-counter");

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("golden path", () => {
  it("scans the react-counter fixture bottom-up", () => {
    const scan = scanReactTree(fixtureDir);
    expect(scan.cycles).toEqual([]);
    expect(scan.migrationOrder.map((f) => f.relativePath)).toEqual([
      "Button.tsx",
      "App.tsx",
    ]);
    expect(scan.migrationOrder[0]?.depth).toBe(0);
    expect(scan.migrationOrder[1]?.depth).toBe(1);
    expect(scan.migrationOrder[0]?.hints.hooks).toContain("useState");
  });

  it("resolves the Solid 2.0 template from the monorepo", () => {
    const dir = resolveTemplateDir();
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "src/App.tsx"))).toBe(true);
  });

  it("dry-run migrate writes stubs + manifest in topo order", async () => {
    const to = fs.mkdtempSync(path.join(os.tmpdir(), "solidify-gold-"));
    tempDirs.push(to);

    const result = await runMigration({
      from: fixtureDir,
      to,
      llmMode: "dry-run",
      maxRetries: 1,
      skipRuntime: true,
    });

    expect(result.ok).toBe(true);
    expect(result.results).toHaveLength(2);
    expect(result.results.every((r) => r.ok)).toBe(true);
    expect(result.results.map((r) => r.source.relativePath)).toEqual([
      "Button.tsx",
      "App.tsx",
    ]);
    expect(fs.existsSync(result.manifestPath)).toBe(true);

    for (const r of result.results) {
      const out = path.join(to, r.targetRelativePath);
      expect(fs.existsSync(out)).toBe(true);
      const body = fs.readFileSync(out, "utf8");
      expect(body).toContain("dry-run");
    }
  });

  it("builtin rules reject Solid 1.x traps", () => {
    const rules = getSolidRules();
    expect(rules.combined).toContain("@solidjs/web");
    expect(rules.combined).toContain("onSettled");

    const hits = findSolid1xTraps(`
      import { render } from "solid-js/web";
      import { createEffect, onMount } from "solid-js";
      createEffect(() => console.log(x()));
      onMount(() => {});
    `);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /solid-js\/web|onMount|createEffect/i.test(h.message))).toBe(
      true,
    );
  });
});
