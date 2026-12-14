import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  SOLID_2_BUILTIN_RULES,
  extractDiagnosticFixGuide,
  findSolid1xTraps,
  getSolidRules,
  loadSolidSkills,
} from "./rules.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeProjectWithSkills(skills: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "solidify-rules-"));
  tempDirs.push(root);
  for (const [rel, content] of Object.entries(skills)) {
    const abs = path.join(root, "node_modules", rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

describe("SOLID_2_BUILTIN_RULES", () => {
  it("mentions critical Solid 2.0 requirements", () => {
    expect(SOLID_2_BUILTIN_RULES).toContain("@solidjs/web");
    expect(SOLID_2_BUILTIN_RULES).toContain("jsxImportSource");
    expect(SOLID_2_BUILTIN_RULES).toContain("createEffect(computeFn, applyFn)");
    expect(SOLID_2_BUILTIN_RULES).toContain("onSettled");
    expect(SOLID_2_BUILTIN_RULES).toContain("<Loading");
    expect(SOLID_2_BUILTIN_RULES).toContain("<Errored");
    expect(SOLID_2_BUILTIN_RULES).toContain("keyed={false}");
    expect(SOLID_2_BUILTIN_RULES).toContain("@solidjs/vite-plugin");
  });
});

describe("findSolid1xTraps", () => {
  it("flags Solid 1.x patterns", () => {
    const source = `
      import { render } from "solid-js/web";
      import { createStore } from "solid-js/store";
      import { onMount, createResource, mergeProps } from "solid-js";
      onMount(() => {});
      const data = createResource(() => fetch("/api"));
      const props = mergeProps(defaults, incoming);
      createEffect(() => console.log(x()));
      return <Suspense><Index each={items()}>{() => null}</Index></Suspense>;
    `;
    const hits = findSolid1xTraps(source);
    const messages = hits.map((h) => h.message);
    expect(messages.some((m) => m.includes("@solidjs/web"))).toBe(true);
    expect(messages.some((m) => m.includes("createStore"))).toBe(true);
    expect(messages.some((m) => m.includes("onMount"))).toBe(true);
    expect(messages.some((m) => m.includes("createResource"))).toBe(true);
    expect(messages.some((m) => m.includes("Suspense"))).toBe(true);
    expect(messages.some((m) => m.includes("Index"))).toBe(true);
    expect(messages.some((m) => m.includes("merge"))).toBe(true);
    expect(messages.some((m) => m.includes("createEffect"))).toBe(true);
  });

  it("allows Solid 2.0 patterns", () => {
    const source = `
      import { render } from "@solidjs/web";
      import { createStore, createEffect, onSettled, For, Show, Loading } from "solid-js";
      createEffect(() => x(), (v) => console.log(v));
      return <Show when={ok()}><For each={items()} keyed={false}>{(i) => i}</For></Show>;
    `;
    expect(findSolid1xTraps(source)).toEqual([]);
  });
});

describe("loadSolidSkills / getSolidRules", () => {
  it("loads skills from node_modules when present", () => {
    const root = makeProjectWithSkills({
      "solid-js/skills/solid-2.0/SKILL.md": "# Solid 2.0 Skill\nUse createSignal.",
      "solid-js/skills/CHEATSHEET.md": "# Cheatsheet\ncreateMemo(async)",
      "solid-js/skills/reactivity-diagnostics/SKILL.md":
        "# Diagnostics\n## STRICT_READ_UNTRACKED\nWrap reads in untrack().\n## REACTIVE_WRITE_IN_OWNED_SCOPE\nDefer writes.",
      "@solidjs/diagnostics/skills/extra/SKILL.md": "# Extra diagnostic skill",
    });

    const skills = loadSolidSkills(root);
    expect(skills.solid20Skill).toContain("createSignal");
    expect(skills.cheatsheet).toContain("createMemo");
    expect(skills.reactivityDiagnostics).toContain("STRICT_READ_UNTRACKED");
    expect(skills.diagnosticsSkills?.length).toBe(1);
    expect(skills.loadedFrom.length).toBeGreaterThanOrEqual(4);

    const bundle = getSolidRules(root);
    expect(bundle.combined).toContain("Solid 2.0 Migration Rules");
    expect(bundle.combined).toContain("createSignal");
  });

  it("returns builtin rules when skills are missing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "solidify-empty-"));
    tempDirs.push(root);
    const bundle = getSolidRules(root);
    expect(bundle.skills.loadedFrom).toEqual([]);
    expect(bundle.combined).toContain("@solidjs/web");
  });
});

describe("extractDiagnosticFixGuide", () => {
  const md = `# Reactivity diagnostics

## STRICT_READ_UNTRACKED

Wrap the read in \`untrack()\`.

## REACTIVE_WRITE_IN_OWNED_SCOPE

Schedule the write outside the owned scope.

## OTHER

Ignore.
`;

  it("extracts the matching section by code", () => {
    const guide = extractDiagnosticFixGuide(md, "STRICT_READ_UNTRACKED");
    expect(guide).toContain("untrack()");
    expect(guide).not.toContain("REACTIVE_WRITE");
  });

  it("accepts [SOLID_*] prefixed codes", () => {
    const guide = extractDiagnosticFixGuide(
      md,
      "[SOLID_REACTIVE_WRITE_IN_OWNED_SCOPE]",
    );
    expect(guide).toContain("Schedule the write");
  });
});
