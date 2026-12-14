/**
 * Phase 3 stub: MCP server for solidify-me.
 * Full stdio + Streamable HTTP implementation lands in Phase 3.
 *
 * Planned tools:
 * - scan_react_tree
 * - get_solid_rules
 * - verify_solid_file
 * - run_parity_check
 */
import {
  formatMigrationTable,
  getSolidRules,
  scanReactTree,
  toManifest,
  verifySolidProject,
} from "@solidify-me/core";

export const MCP_TOOLS = [
  "scan_react_tree",
  "get_solid_rules",
  "verify_solid_file",
  "run_parity_check",
] as const;

export type McpToolName = (typeof MCP_TOOLS)[number];

/** Programmatic handlers usable before the MCP transport is wired. */
export const mcpHandlers = {
  scan_react_tree(reactSrcDir: string) {
    const result = scanReactTree(reactSrcDir);
    return {
      table: formatMigrationTable(result),
      manifest: toManifest(result),
    };
  },
  get_solid_rules(solidProjectDir?: string) {
    return getSolidRules(solidProjectDir);
  },
  async verify_solid_file(solidProjectDir: string, file?: string) {
    return verifySolidProject(solidProjectDir, file ? { file } : {});
  },
};

export function listTools(): readonly McpToolName[] {
  return MCP_TOOLS;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(
    "@solidify-me/mcp Phase 3 stub. Planned tools:",
    MCP_TOOLS.join(", "),
  );
  console.log("Use @solidify-me/cli or @solidify-me/core until MCP transport ships.");
}
