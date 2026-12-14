import { z } from "zod";

export const ScanReactTreeInputSchema = z.object({
  reactSrcDir: z
    .string()
    .min(1)
    .describe("Absolute or relative path to the React source directory to scan"),
  include: z
    .array(z.string())
    .optional()
    .describe("Optional glob patterns relative to reactSrcDir"),
  exclude: z
    .array(z.string())
    .optional()
    .describe("Optional glob patterns to exclude"),
});

export const GetSolidRulesInputSchema = z.object({
  solidProjectDir: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Optional Solid project directory; when set, loads solid-js skills from its node_modules",
    ),
  includeBuiltinOnly: z
    .boolean()
    .optional()
    .describe("If true, return only built-in Solid 2.0 rules (skip skill files)"),
});

export const VerifySolidFileInputSchema = z.object({
  solidProjectDir: z
    .string()
    .min(1)
    .describe("Path to the Solid 2.0 project root"),
  file: z
    .string()
    .min(1)
    .optional()
    .describe("Optional project-relative file to focus trap scanning on"),
  skipTsc: z.boolean().optional().describe("Skip tsc --noEmit"),
  skipEslint: z.boolean().optional().describe("Skip eslint"),
  runtimeUrl: z
    .string()
    .url()
    .optional()
    .describe(
      "Vite dev server base URL enabling POST /__solid/diagnostics via Playwright",
    ),
  pagePath: z
    .string()
    .optional()
    .describe("Path to open on the runtime URL (default /)"),
});

export const RunParityCheckInputSchema = z.object({
  reactUrl: z.string().url().describe("Baseline React app URL"),
  solidUrl: z.string().url().describe("Migrated Solid 2.0 app URL"),
  outDir: z
    .string()
    .optional()
    .describe("Directory for screenshots and DOM snapshots"),
  pagePath: z.string().optional().describe("Path on both apps (default /)"),
  threshold: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe("Screenshot diff ratio threshold (0–1, default 0.1)"),
});

export type ScanReactTreeInput = z.infer<typeof ScanReactTreeInputSchema>;
export type GetSolidRulesInput = z.infer<typeof GetSolidRulesInputSchema>;
export type VerifySolidFileInput = z.infer<typeof VerifySolidFileInputSchema>;
export type RunParityCheckInput = z.infer<typeof RunParityCheckInputSchema>;

/** Tool names exposed by the solidify-me MCP server. */
export const MCP_TOOL_NAMES = [
  "scan_react_tree",
  "get_solid_rules",
  "verify_solid_file",
  "run_parity_check",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
