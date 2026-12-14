import path from "node:path";
import { Project, type SourceFile, SyntaxKind } from "ts-morph";

/** React hooks we flag as migration hints. */
export const REACT_HOOKS = [
  "useState",
  "useEffect",
  "useMemo",
  "useCallback",
  "useRef",
  "useContext",
  "useReducer",
  "useLayoutEffect",
  "useImperativeHandle",
  "useId",
  "useTransition",
  "useDeferredValue",
] as const;

/** Ecosystem packages that need Solid alternatives. */
export const REACT_ECOSYSTEM_PACKAGES = [
  "framer-motion",
  "react-router",
  "react-router-dom",
  "lucide-react",
  "@mui/material",
  "@chakra-ui/react",
  "react-query",
  "@tanstack/react-query",
  "react-hook-form",
  "styled-components",
  "@emotion/react",
  "@emotion/styled",
] as const;

export type ReactHook = (typeof REACT_HOOKS)[number];
export type ReactEcosystemPackage = (typeof REACT_ECOSYSTEM_PACKAGES)[number];

export interface MigrationHints {
  hooks: ReactHook[];
  ecosystemPackages: ReactEcosystemPackage[];
  hasJsx: boolean;
  isComponent: boolean;
}

export interface ScannedFile {
  /** Absolute path to the source file. */
  absolutePath: string;
  /** Path relative to the scanned root. */
  relativePath: string;
  /** Local imports (relative paths resolved to absolute). */
  localImports: string[];
  /** Topological depth: 0 = leaf (no local imports), N = root views. */
  depth: number;
  hints: MigrationHints;
}

export interface ScanResult {
  rootDir: string;
  files: ScannedFile[];
  /** Files ordered bottom-up (leaves first). */
  migrationOrder: ScannedFile[];
  cycles: string[][];
}

export interface ScanOptions {
  /** Glob patterns relative to rootDir. Default includes all ts/tsx files. */
  include?: string[];
  /** Paths/globs to skip. */
  exclude?: string[];
  /** tsconfig path for resolution (optional). */
  tsConfigPath?: string;
}

const DEFAULT_INCLUDE = ["**/*.{ts,tsx}"];
const DEFAULT_EXCLUDE = [
  "**/node_modules/**",
  "**/dist/**",
  "**/build/**",
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.spec.ts",
  "**/*.spec.tsx",
  "**/vite.config.*",
  "**/vitest.config.*",
];

function normalizePath(p: string): string {
  return path.resolve(p).replace(/\\/g, "/");
}

function isLocalImport(specifier: string): boolean {
  return (
    specifier.startsWith("./") ||
    specifier.startsWith("../") ||
    specifier.startsWith("/")
  );
}

function resolveImport(
  fromFile: string,
  specifier: string,
  knownFiles: Set<string>,
): string | undefined {
  if (!isLocalImport(specifier)) return undefined;

  const dir = path.dirname(fromFile);
  const resolved = normalizePath(path.resolve(dir, specifier));

  const candidates = [
    resolved,
    `${resolved}.ts`,
    `${resolved}.tsx`,
    `${resolved}/index.ts`,
    `${resolved}/index.tsx`,
  ];

  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return undefined;
}

function detectHooks(sourceFile: SourceFile): ReactHook[] {
  const found = new Set<ReactHook>();
  const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier);

  for (const id of identifiers) {
    const name = id.getText();
    if ((REACT_HOOKS as readonly string[]).includes(name)) {
      found.add(name as ReactHook);
    }
  }
  return [...found].sort() as ReactHook[];
}

function detectEcosystemPackages(
  sourceFile: SourceFile,
): ReactEcosystemPackage[] {
  const found = new Set<ReactEcosystemPackage>();

  for (const decl of sourceFile.getImportDeclarations()) {
    const module = decl.getModuleSpecifierValue();
    for (const pkg of REACT_ECOSYSTEM_PACKAGES) {
      if (module === pkg || module.startsWith(`${pkg}/`)) {
        found.add(pkg);
      }
    }
  }
  return [...found].sort() as ReactEcosystemPackage[];
}

function hasJsx(sourceFile: SourceFile): boolean {
  return (
    sourceFile.getDescendantsOfKind(SyntaxKind.JsxElement).length > 0 ||
    sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement).length >
      0 ||
    sourceFile.getDescendantsOfKind(SyntaxKind.JsxFragment).length > 0
  );
}

function looksLikeComponent(sourceFile: SourceFile, relativePath: string): boolean {
  if (!relativePath.endsWith(".tsx") && !hasJsx(sourceFile)) return false;

  // Exported function/const with PascalCase name is a strong signal
  for (const fn of sourceFile.getFunctions()) {
    const name = fn.getName();
    if (fn.isExported() && name && /^[A-Z]/.test(name)) return true;
  }
  for (const v of sourceFile.getVariableDeclarations()) {
    const name = v.getName();
    if (v.isExported() && /^[A-Z]/.test(name)) return true;
  }
  return hasJsx(sourceFile);
}

/**
 * Build a directed dependency graph and topological order for migration.
 * Depth 0 = leaf components (no local imports); higher depths depend on lower ones.
 */
export function scanReactTree(
  rootDir: string,
  options: ScanOptions = {},
): ScanResult {
  const absoluteRoot = normalizePath(rootDir);
  const include = options.include ?? DEFAULT_INCLUDE;
  const exclude = options.exclude ?? DEFAULT_EXCLUDE;

  const project = new Project({
    ...(options.tsConfigPath
      ? { tsConfigFilePath: options.tsConfigPath }
      : {
          compilerOptions: {
            allowJs: false,
            jsx: 4, // React JSX
            target: 99, // ESNext
            module: 99,
            moduleResolution: 100, // Bundler
          },
        }),
    skipAddingFilesFromTsConfig: !options.tsConfigPath,
  });

  const patterns = include.map((g) => path.join(absoluteRoot, g));
  project.addSourceFilesAtPaths([
    ...patterns,
    ...exclude.map((e) => `!${path.join(absoluteRoot, e)}`),
  ]);

  const sourceFiles = project
    .getSourceFiles()
    .filter((sf) => {
      const p = normalizePath(sf.getFilePath());
      if (!p.startsWith(absoluteRoot) || p.includes("/node_modules/")) {
        return false;
      }
      // Skip declaration files and tests
      if (p.endsWith(".d.ts")) return false;
      if (/\.(test|spec)\.(tsx?|jsx?)$/.test(p)) return false;
      return true;
    });

  const knownFiles = new Set(
    sourceFiles.map((sf) => normalizePath(sf.getFilePath())),
  );

  // adjacency: file -> local imports (dependencies)
  const deps = new Map<string, Set<string>>();
  const fileMeta = new Map<
    string,
    { relativePath: string; sourceFile: SourceFile }
  >();

  for (const sf of sourceFiles) {
    const abs = normalizePath(sf.getFilePath());
    const relativePath = path.relative(absoluteRoot, abs).replace(/\\/g, "/");
    fileMeta.set(abs, { relativePath, sourceFile: sf });

    const localImports = new Set<string>();
    for (const decl of sf.getImportDeclarations()) {
      const spec = decl.getModuleSpecifierValue();
      const resolved = resolveImport(abs, spec, knownFiles);
      if (resolved && resolved !== abs) {
        localImports.add(resolved);
      }
    }
    deps.set(abs, localImports);
  }

  const { order, cycles, depths } = topologicalSortWithDepth(deps);

  const files: ScannedFile[] = [];
  for (const abs of order.length > 0 ? order : [...knownFiles]) {
    const meta = fileMeta.get(abs);
    if (!meta) continue;
    const localImports = [...(deps.get(abs) ?? [])].map((imp) => {
      const m = fileMeta.get(imp);
      return m?.relativePath ?? path.relative(absoluteRoot, imp);
    });

    files.push({
      absolutePath: abs,
      relativePath: meta.relativePath,
      localImports,
      depth: depths.get(abs) ?? 0,
      hints: {
        hooks: detectHooks(meta.sourceFile),
        ecosystemPackages: detectEcosystemPackages(meta.sourceFile),
        hasJsx: hasJsx(meta.sourceFile),
        isComponent: looksLikeComponent(meta.sourceFile, meta.relativePath),
      },
    });
  }

  // Sort migration order by depth ascending (leaves first), then path
  const migrationOrder = [...files].sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.relativePath.localeCompare(b.relativePath);
  });

  return {
    rootDir: absoluteRoot,
    files: migrationOrder,
    migrationOrder,
    cycles,
  };
}

/**
 * Kahn-style topo sort with cycle breaking.
 * Depth of a node = 1 + max(depth of its dependencies), or 0 if none.
 */
export function topologicalSortWithDepth(
  deps: Map<string, Set<string>>,
): {
  order: string[];
  cycles: string[][];
  depths: Map<string, number>;
} {
  const nodes = [...deps.keys()];
  const indegree = new Map<string, number>();
  const reverse = new Map<string, Set<string>>(); // dep -> dependents

  for (const n of nodes) {
    indegree.set(n, 0);
    reverse.set(n, new Set());
  }

  for (const [node, imports] of deps) {
    for (const imp of imports) {
      if (!deps.has(imp)) continue;
      indegree.set(node, (indegree.get(node) ?? 0) + 1);
      reverse.get(imp)?.add(node);
    }
  }

  const queue: string[] = [];
  for (const [n, deg] of indegree) {
    if (deg === 0) queue.push(n);
  }
  queue.sort();

  const order: string[] = [];
  const depths = new Map<string, number>();

  while (queue.length > 0) {
    const node = queue.shift()!;
    order.push(node);

    const nodeDeps = deps.get(node) ?? new Set();
    let maxDepDepth = -1;
    for (const d of nodeDeps) {
      if (depths.has(d)) {
        maxDepDepth = Math.max(maxDepDepth, depths.get(d)!);
      }
    }
    depths.set(node, maxDepDepth + 1);

    for (const dependent of reverse.get(node) ?? []) {
      const next = (indegree.get(dependent) ?? 1) - 1;
      indegree.set(dependent, next);
      if (next === 0) {
        queue.push(dependent);
        queue.sort();
      }
    }
  }

  const cycles: string[][] = [];
  const remaining = nodes.filter((n) => !order.includes(n));

  if (remaining.length > 0) {
    // Break cycles: emit remaining nodes with estimated depth, record cycle groups
    const visited = new Set<string>();
    for (const start of remaining) {
      if (visited.has(start)) continue;
      const cycle = findCycle(start, deps, new Set(remaining));
      if (cycle.length > 0) {
        cycles.push(cycle);
        for (const c of cycle) visited.add(c);
      } else {
        visited.add(start);
      }
    }

    // Assign depths for remaining (break cycle by treating as depth based on resolved deps)
    for (const node of remaining) {
      const nodeDeps = deps.get(node) ?? new Set();
      let maxDepDepth = -1;
      for (const d of nodeDeps) {
        if (depths.has(d)) {
          maxDepDepth = Math.max(maxDepDepth, depths.get(d)!);
        }
      }
      depths.set(node, Math.max(0, maxDepDepth + 1));
      order.push(node);
    }
  }

  return { order, cycles, depths };
}

function findCycle(
  start: string,
  deps: Map<string, Set<string>>,
  remaining: Set<string>,
): string[] {
  const stack: string[] = [];
  const inStack = new Set<string>();
  const seen = new Set<string>();

  function dfs(node: string): string[] | undefined {
    if (inStack.has(node)) {
      const idx = stack.indexOf(node);
      return stack.slice(idx);
    }
    if (seen.has(node) || !remaining.has(node)) return undefined;
    seen.add(node);
    stack.push(node);
    inStack.add(node);

    for (const next of deps.get(node) ?? []) {
      const cycle = dfs(next);
      if (cycle) return cycle;
    }

    stack.pop();
    inStack.delete(node);
    return undefined;
  }

  return dfs(start) ?? [start];
}

/** Serialize scan result as a migration manifest JSON. */
export function toManifest(result: ScanResult): Record<string, unknown> {
  return {
    rootDir: result.rootDir,
    fileCount: result.files.length,
    cycleCount: result.cycles.length,
    cycles: result.cycles.map((c) =>
      c.map((abs) => {
        const f = result.files.find((x) => x.absolutePath === abs);
        return f?.relativePath ?? abs;
      }),
    ),
    migrationOrder: result.migrationOrder.map((f) => ({
      path: f.relativePath,
      depth: f.depth,
      localImports: f.localImports,
      hints: f.hints,
    })),
  };
}

/** Pretty-print a topological migration table. */
export function formatMigrationTable(result: ScanResult): string {
  const rows = result.migrationOrder.map((f) => {
    const hooks = f.hints.hooks.length ? f.hints.hooks.join(", ") : "—";
    const eco = f.hints.ecosystemPackages.length
      ? f.hints.ecosystemPackages.join(", ")
      : "—";
    return {
      depth: String(f.depth),
      path: f.relativePath,
      component: f.hints.isComponent ? "yes" : "no",
      hooks,
      ecosystem: eco,
    };
  });

  const headers = ["depth", "path", "component", "hooks", "ecosystem"] as const;
  const widths = Object.fromEntries(
    headers.map((h) => [
      h,
      Math.max(h.length, ...rows.map((r) => r[h].length)),
    ]),
  ) as Record<(typeof headers)[number], number>;

  const line = (cols: Record<(typeof headers)[number], string>) =>
    headers.map((h) => cols[h].padEnd(widths[h])).join("  ");

  const headerLine = line(
    Object.fromEntries(headers.map((h) => [h, h])) as Record<
      (typeof headers)[number],
      string
    >,
  );
  const sep = headers.map((h) => "-".repeat(widths[h])).join("  ");
  const body = rows.map((r) => line(r)).join("\n");

  let out = `${headerLine}\n${sep}\n${body}`;
  if (result.cycles.length > 0) {
    out += `\n\nWarning: ${result.cycles.length} circular import group(s) broken for ordering.`;
  }
  return out;
}
