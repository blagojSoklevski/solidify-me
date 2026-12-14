import path from "node:path";
import {
  formatMigrationTable,
  getSolidRules,
  runParityCheck,
  scanReactTree,
  toManifest,
  verifySolidProject,
  type VerifyOptions,
} from "@solidify-me/core";
import type {
  GetSolidRulesInput,
  RunParityCheckInput,
  ScanReactTreeInput,
  VerifySolidFileInput,
} from "./schemas.js";

function resolveDir(dir: string): string {
  return path.resolve(dir);
}

export function handleScanReactTree(input: ScanReactTreeInput) {
  const reactSrcDir = resolveDir(input.reactSrcDir);
  const result = scanReactTree(reactSrcDir, {
    ...(input.include ? { include: input.include } : {}),
    ...(input.exclude ? { exclude: input.exclude } : {}),
  });

  return {
    rootDir: result.rootDir,
    fileCount: result.files.length,
    cycleCount: result.cycles.length,
    table: formatMigrationTable(result),
    manifest: toManifest(result),
  };
}

export function handleGetSolidRules(input: GetSolidRulesInput = {}) {
  if (input.includeBuiltinOnly) {
    const bundle = getSolidRules(undefined);
    return {
      combined: bundle.builtin,
      builtin: bundle.builtin,
      loadedFrom: [] as string[],
      skillsAvailable: false,
    };
  }

  const projectDir = input.solidProjectDir
    ? resolveDir(input.solidProjectDir)
    : undefined;
  const bundle = getSolidRules(projectDir);

  return {
    combined: bundle.combined,
    builtin: bundle.builtin,
    loadedFrom: bundle.skills.loadedFrom,
    skillsAvailable: bundle.skills.loadedFrom.length > 0,
    hasSolid20Skill: Boolean(bundle.skills.solid20Skill),
    hasCheatsheet: Boolean(bundle.skills.cheatsheet),
    hasReactivityDiagnostics: Boolean(bundle.skills.reactivityDiagnostics),
  };
}

export async function handleVerifySolidFile(input: VerifySolidFileInput) {
  const solidProjectDir = resolveDir(input.solidProjectDir);
  const options: VerifyOptions = {
    skipTsc: input.skipTsc ?? false,
    skipEslint: input.skipEslint ?? false,
  };
  if (input.file) options.file = input.file;
  if (input.runtimeUrl) {
    options.runtime = {
      baseUrl: input.runtimeUrl,
      pagePath: input.pagePath ?? "/",
    };
  }

  const result = await verifySolidProject(solidProjectDir, options);

  return {
    ok: result.ok,
    projectDir: result.projectDir,
    tscErrors: result.tscErrors,
    eslintErrors: result.eslintErrors,
    diagnosticCodes: result.diagnosticCodes,
    runtimeDiagnostics: result.runtimeDiagnostics,
    trapHits: result.trapHits,
    fixGuides: result.fixGuides,
  };
}

export async function handleRunParityCheck(input: RunParityCheckInput) {
  const result = await runParityCheck({
    reactUrl: input.reactUrl,
    solidUrl: input.solidUrl,
    ...(input.outDir ? { outDir: input.outDir } : {}),
    ...(input.pagePath ? { pagePath: input.pagePath } : {}),
    ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
  });

  return {
    ok: result.ok,
    summary: result.summary,
    viewports: result.viewports.map((v) => ({
      name: v.viewport.name,
      screenshotDiffRatio: v.screenshotDiffRatio,
      domEqual: v.domEqual,
      styleMismatchCount: v.styleMismatches.length,
      reactScreenshot: v.reactScreenshot,
      solidScreenshot: v.solidScreenshot,
      diffScreenshot: v.diffScreenshot,
    })),
  };
}

/** Programmatic handlers (also used by unit tests). */
export const mcpHandlers = {
  scan_react_tree: handleScanReactTree,
  get_solid_rules: handleGetSolidRules,
  verify_solid_file: handleVerifySolidFile,
  run_parity_check: handleRunParityCheck,
};
