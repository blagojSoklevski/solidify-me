import fs from "node:fs";
import path from "node:path";

/** Built-in Solid 2.0 migration rules that override LLM defaults / Solid 1.x habits. */
export const SOLID_2_BUILTIN_RULES = `# Solid 2.0 Migration Rules (enforced by solidify-me)

## Packages & JSX Config
- Import renderers and DOM utilities from \`@solidjs/web\` (NOT \`solid-js/web\`).
- \`tsconfig.json\` MUST set \`"jsx": "preserve"\` and \`"jsxImportSource": "@solidjs/web"\`.
- Import \`createStore\` from \`solid-js\` (NOT \`solid-js/store\`).
- Vite config MUST use \`@solidjs/vite-plugin\` (Oxc-based), NOT \`vite-plugin-solid\`.

## Effects & Lifecycle
- Single-argument \`createEffect(fn)\` is FORBIDDEN.
- Use two-step \`createEffect(computeFn, applyFn)\` where \`computeFn\` reads signals and \`applyFn(value, prev)\` performs DOM/side effects.
- \`onMount\` is removed; use \`onSettled(() => { ... })\` for post-render DOM setup.
- Use \`onCleanup(() => { ... })\` for disposal.

## Async & Error Boundaries
- \`createResource\` is removed; pass async functions into \`createMemo(async () => ...)\`.
- Replace \`<Suspense>\` with \`<Loading fallback={...}>\`.
- Replace \`<ErrorBoundary>\` with \`<Errored fallback={...}>\`.

## Control Flow, Props & Styling
- NEVER destructure \`props\`. Use \`props.foo\` or \`merge\` / \`omit\` from \`solid-js\` (replacing \`mergeProps\` / \`splitProps\`).
- Replace \`<Index>\` with \`<For each={items()} keyed={false}>\`.
- Use \`<Show when={cond()} fallback={...}>\` for conditionals.
- Use \`class\` instead of \`className\`, \`for\` instead of \`htmlFor\`.
- Prefer object syntax \`class={{ active: isOpen() }}\` instead of \`classList\`.

## Solid 1.x → 2.0 Traps (do NOT emit these)
| Solid 1.x | Solid 2.0 |
|-----------|-----------|
| \`from "solid-js/web"\` | \`from "@solidjs/web"\` |
| \`from "solid-js/store"\` | \`from "solid-js"\` (\`createStore\`) |
| \`createEffect(() => { ... })\` | \`createEffect(compute, apply)\` |
| \`onMount(() => {})\` | \`onSettled(() => {})\` |
| \`createResource(...)\` | \`createMemo(async () => ...)\` |
| \`<Suspense>\` | \`<Loading>\` |
| \`<ErrorBoundary>\` | \`<Errored>\` |
| \`mergeProps\` / \`splitProps\` | \`merge\` / \`omit\` |
| \`<Index each={...}>\` | \`<For each={...} keyed={false}>\` |
| \`className\` / \`htmlFor\` / \`classList\` | \`class\` / \`for\` / object \`class\` |
| \`vite-plugin-solid\` | \`@solidjs/vite-plugin\` |
`;

export interface LoadedSkills {
  solid20Skill?: string;
  cheatsheet?: string;
  reactivityDiagnostics?: string;
  diagnosticsSkills?: string[];
  loadedFrom: string[];
}

export interface SolidRulesBundle {
  builtin: string;
  skills: LoadedSkills;
  /** Combined prompt-ready text. */
  combined: string;
}

const SKILL_CANDIDATES = [
  "solid-js/skills/solid-2.0/SKILL.md",
  "solid-js/skills/CHEATSHEET.md",
  "solid-js/skills/reactivity-diagnostics/SKILL.md",
] as const;

/**
 * Dynamically load Solid 2.0 official skills from the target project's node_modules.
 * Falls back gracefully when packages are not installed yet.
 */
export function loadSolidSkills(projectDir: string): LoadedSkills {
  const loadedFrom: string[] = [];
  const nm = path.join(projectDir, "node_modules");

  const readIfExists = (rel: string): string | undefined => {
    const full = path.join(nm, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      loadedFrom.push(full);
      return fs.readFileSync(full, "utf8");
    }
    return undefined;
  };

  const solid20Skill = readIfExists(SKILL_CANDIDATES[0]);
  const cheatsheet = readIfExists(SKILL_CANDIDATES[1]);
  const reactivityDiagnostics = readIfExists(SKILL_CANDIDATES[2]);

  const diagnosticsSkills: string[] = [];
  const diagSkillsDir = path.join(nm, "@solidjs/diagnostics/skills");
  if (fs.existsSync(diagSkillsDir) && fs.statSync(diagSkillsDir).isDirectory()) {
    const entries = fs.readdirSync(diagSkillsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const skillPath = path.join(diagSkillsDir, entry.name, "SKILL.md");
        if (fs.existsSync(skillPath)) {
          diagnosticsSkills.push(fs.readFileSync(skillPath, "utf8"));
          loadedFrom.push(skillPath);
        }
      } else if (entry.name.endsWith(".md")) {
        const skillPath = path.join(diagSkillsDir, entry.name);
        diagnosticsSkills.push(fs.readFileSync(skillPath, "utf8"));
        loadedFrom.push(skillPath);
      }
    }
  }

  return {
    ...(solid20Skill !== undefined ? { solid20Skill } : {}),
    ...(cheatsheet !== undefined ? { cheatsheet } : {}),
    ...(reactivityDiagnostics !== undefined ? { reactivityDiagnostics } : {}),
    diagnosticsSkills,
    loadedFrom,
  };
}

/** Combine builtin rules with dynamically loaded skills into a single prompt block. */
export function getSolidRules(projectDir?: string): SolidRulesBundle {
  const skills = projectDir
    ? loadSolidSkills(projectDir)
    : {
        diagnosticsSkills: [],
        loadedFrom: [],
      };

  const parts: string[] = [SOLID_2_BUILTIN_RULES];

  if (skills.solid20Skill) {
    parts.push("\n---\n# Official solid-2.0/SKILL.md\n", skills.solid20Skill);
  }
  if (skills.cheatsheet) {
    parts.push("\n---\n# Official CHEATSHEET.md\n", skills.cheatsheet);
  }
  if (skills.reactivityDiagnostics) {
    parts.push(
      "\n---\n# Official reactivity-diagnostics/SKILL.md\n",
      skills.reactivityDiagnostics,
    );
  }
  for (const skill of skills.diagnosticsSkills ?? []) {
    parts.push("\n---\n# @solidjs/diagnostics skill\n", skill);
  }

  return {
    builtin: SOLID_2_BUILTIN_RULES,
    skills,
    combined: parts.join("\n"),
  };
}

/**
 * Extract the matching repair section from reactivity-diagnostics/SKILL.md
 * for a given diagnostic code like `STRICT_READ_UNTRACKED` or `[SOLID_STRICT_READ_UNTRACKED]`.
 */
export function extractDiagnosticFixGuide(
  diagnosticsMarkdown: string,
  diagnosticCode: string,
): string | undefined {
  const normalized = diagnosticCode
    .replace(/^\[?SOLID_/, "")
    .replace(/\]$/, "")
    .replace(/^\[/, "")
    .replace(/\]$/, "");

  // Match headings like ## STRICT_READ_UNTRACKED or ### `[STRICT_READ_UNTRACKED]`
  const headingPattern = new RegExp(
    `^#{1,4}\\s+.*?(?:\`?\\[?SOLID_)?${escapeRegExp(normalized)}\\]?\`?.*?$`,
    "im",
  );

  const match = headingPattern.exec(diagnosticsMarkdown);
  if (!match || match.index === undefined) {
    // Fallback: search for the bare code token in a fenced/section context
    const token = new RegExp(
      `(?:^|\\n)(#{1,4}[^\\n]*${escapeRegExp(normalized)}[^\\n]*\\n[\\s\\S]*?)(?=\\n#{1,4}\\s|$)`,
      "i",
    );
    const fallback = token.exec(diagnosticsMarkdown);
    return fallback?.[1]?.trim();
  }

  const start = match.index;
  const after = diagnosticsMarkdown.slice(start);
  const nextHeading = /\n#{1,4}\s/.exec(after.slice(match[0].length));
  const end = nextHeading
    ? match[0].length + (nextHeading.index ?? 0)
    : after.length;

  return after.slice(0, end).trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Known Solid 1.x patterns that must never appear in migrated output. */
export const SOLID_1X_TRAPS = [
  { pattern: /from\s+["']solid-js\/web["']/, message: "Use @solidjs/web, not solid-js/web" },
  { pattern: /from\s+["']solid-js\/store["']/, message: "Import createStore from solid-js, not solid-js/store" },
  { pattern: /\bonMount\s*\(/, message: "onMount is removed; use onSettled" },
  { pattern: /\bcreateResource\s*\(/, message: "createResource is removed; use createMemo(async () => ...)" },
  { pattern: /<Suspense[\s>]/, message: "Replace <Suspense> with <Loading>" },
  { pattern: /<ErrorBoundary[\s>]/, message: "Replace <ErrorBoundary> with <Errored>" },
  { pattern: /\bmergeProps\s*\(/, message: "Use merge() instead of mergeProps" },
  { pattern: /\bsplitProps\s*\(/, message: "Use omit() instead of splitProps" },
  { pattern: /<Index\s/, message: "Replace <Index> with <For keyed={false}>" },
  { pattern: /\bclassName=/, message: "Use class instead of className" },
  { pattern: /\bhtmlFor=/, message: "Use for instead of htmlFor" },
  { pattern: /\bclassList=/, message: "Use object class={{ }} instead of classList" },
] as const;

export interface TrapHit {
  message: string;
  pattern: string;
}

/**
 * Detect single-argument createEffect(fn) calls (Solid 1.x style).
 * Solid 2.0 requires createEffect(computeFn, applyFn).
 */
export function hasSingleArgCreateEffect(source: string): boolean {
  const re = /createEffect\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const args = readCallArgs(source, match.index + match[0].length - 1);
    if (args === undefined) continue;
    // One top-level argument ⇒ forbidden; two+ ⇒ Solid 2.0 form
    if (splitTopLevelArgs(args).length === 1) return true;
  }
  return false;
}

/** Read balanced (...) contents starting at the '(' index. */
function readCallArgs(source: string, openParenIndex: number): string | undefined {
  if (source[openParenIndex] !== "(") return undefined;
  let depth = 0;
  let inStr: string | null = null;
  for (let i = openParenIndex; i < source.length; i++) {
    const ch = source[i]!;
    const prev = source[i - 1];
    if (inStr) {
      if (ch === inStr && prev !== "\\") inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inStr = ch;
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return source.slice(openParenIndex + 1, i);
    }
  }
  return undefined;
}

function splitTopLevelArgs(args: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr: string | null = null;
  let start = 0;
  for (let i = 0; i < args.length; i++) {
    const ch = args[i]!;
    const prev = args[i - 1];
    if (inStr) {
      if (ch === inStr && prev !== "\\") inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inStr = ch;
      continue;
    }
    if (ch === "(" || ch === "{" || ch === "[") depth++;
    else if (ch === ")" || ch === "}" || ch === "]") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(args.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = args.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

/** Scan source text for Solid 1.x trap patterns. */
export function findSolid1xTraps(source: string): TrapHit[] {
  const hits: TrapHit[] = [];
  for (const trap of SOLID_1X_TRAPS) {
    if (trap.pattern.test(source)) {
      hits.push({ message: trap.message, pattern: String(trap.pattern) });
    }
  }
  if (hasSingleArgCreateEffect(source)) {
    hits.push({
      message:
        "Single-argument createEffect is forbidden; use createEffect(compute, apply)",
      pattern: "createEffect(single-arg)",
    });
  }
  return hits;
}
