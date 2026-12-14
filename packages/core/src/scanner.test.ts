import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  formatMigrationTable,
  scanReactTree,
  toManifest,
  topologicalSortWithDepth,
} from "./scanner.js";

const tempDirs: string[] = [];

function makeTempProject(
  files: Record<string, string>,
): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "solidify-scan-"));
  tempDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("topologicalSortWithDepth", () => {
  it("assigns depth 0 to leaves and increments for dependents", () => {
    const deps = new Map<string, Set<string>>([
      ["Button.tsx", new Set()],
      ["Card.tsx", new Set(["Button.tsx"])],
      ["Page.tsx", new Set(["Card.tsx", "Button.tsx"])],
    ]);
    const { order, depths, cycles } = topologicalSortWithDepth(deps);
    expect(cycles).toEqual([]);
    expect(depths.get("Button.tsx")).toBe(0);
    expect(depths.get("Card.tsx")).toBe(1);
    expect(depths.get("Page.tsx")).toBe(2);
    expect(order.indexOf("Button.tsx")).toBeLessThan(order.indexOf("Card.tsx"));
    expect(order.indexOf("Card.tsx")).toBeLessThan(order.indexOf("Page.tsx"));
  });

  it("breaks circular imports and records cycles", () => {
    const deps = new Map<string, Set<string>>([
      ["A.tsx", new Set(["B.tsx"])],
      ["B.tsx", new Set(["A.tsx"])],
      ["C.tsx", new Set()],
    ]);
    const { order, cycles, depths } = topologicalSortWithDepth(deps);
    expect(order).toHaveLength(3);
    expect(cycles.length).toBeGreaterThanOrEqual(1);
    expect(depths.get("C.tsx")).toBe(0);
  });
});

describe("scanReactTree", () => {
  it("orders leaf components before pages and detects hooks", () => {
    const root = makeTempProject({
      "src/components/Button.tsx": `
        import React, { useState } from "react";
        export function Button() {
          const [n, setN] = useState(0);
          return <button onClick={() => setN(n + 1)}>{n}</button>;
        }
      `,
      "src/components/Card.tsx": `
        import { Button } from "./Button";
        import { useEffect } from "react";
        export function Card() {
          useEffect(() => {}, []);
          return <div><Button /></div>;
        }
      `,
      "src/pages/Home.tsx": `
        import { Card } from "../components/Card";
        import { motion } from "framer-motion";
        export function Home() {
          return <motion.div><Card /></motion.div>;
        }
      `,
    });

    const result = scanReactTree(path.join(root, "src"));
    expect(result.files.length).toBe(3);

    const byPath = Object.fromEntries(
      result.migrationOrder.map((f) => [f.relativePath, f]),
    );

    expect(byPath["components/Button.tsx"]?.depth).toBe(0);
    expect(byPath["components/Card.tsx"]?.depth).toBe(1);
    expect(byPath["pages/Home.tsx"]?.depth).toBe(2);

    expect(byPath["components/Button.tsx"]?.hints.hooks).toContain("useState");
    expect(byPath["components/Card.tsx"]?.hints.hooks).toContain("useEffect");
    expect(byPath["pages/Home.tsx"]?.hints.ecosystemPackages).toContain(
      "framer-motion",
    );

    const orderPaths = result.migrationOrder.map((f) => f.relativePath);
    expect(orderPaths.indexOf("components/Button.tsx")).toBeLessThan(
      orderPaths.indexOf("components/Card.tsx"),
    );
    expect(orderPaths.indexOf("components/Card.tsx")).toBeLessThan(
      orderPaths.indexOf("pages/Home.tsx"),
    );

    const table = formatMigrationTable(result);
    expect(table).toContain("components/Button.tsx");
    expect(table).toContain("useState");

    const manifest = toManifest(result);
    expect(manifest.fileCount).toBe(3);
  });

  it("marks JSX components correctly", () => {
    const root = makeTempProject({
      "src/utils/math.ts": `export const add = (a: number, b: number) => a + b;`,
      "src/Widget.tsx": `
        export function Widget() {
          return <span>hi</span>;
        }
      `,
    });
    const result = scanReactTree(path.join(root, "src"));
    const math = result.files.find((f) => f.relativePath === "utils/math.ts");
    const widget = result.files.find((f) => f.relativePath === "Widget.tsx");
    expect(math?.hints.isComponent).toBe(false);
    expect(widget?.hints.isComponent).toBe(true);
    expect(widget?.hints.hasJsx).toBe(true);
  });
});
