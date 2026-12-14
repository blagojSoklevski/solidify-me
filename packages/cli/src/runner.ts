import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  getSolidRules,
  scanReactTree,
  verifySolidProject,
  type ScannedFile,
  type VerifyResult,
} from "@solidify-me/core";

export interface MigrateOptions {
  from: string;
  to: string;
  maxRetries?: number;
  /** Prefer Anthropic SDK if ANTHROPIC_API_KEY is set; else try `claude -p`. */
  llmMode?: "auto" | "anthropic" | "claude-cli" | "dry-run";
  skipRuntime?: boolean;
  /** Skip tsc/eslint/trap verify (implied for dry-run stubs). */
  skipVerify?: boolean;
  runtimeBaseUrl?: string;
}

export interface FileMigrationResult {
  source: ScannedFile;
  targetRelativePath: string;
  attempts: number;
  ok: boolean;
  verify?: VerifyResult;
  error?: string;
}

export interface MigrateResult {
  ok: boolean;
  results: FileMigrationResult[];
  manifestPath: string;
}

export interface LlmRequest {
  system: string;
  user: string;
}

export interface LlmProvider {
  complete(req: LlmRequest): Promise<string>;
}

/** Build the system prompt for a single-file migration. */
export function buildMigrationSystemPrompt(
  solidProjectDir: string,
  migratedChildTypes: string[],
): string {
  const rules = getSolidRules(solidProjectDir);
  const childContext =
    migratedChildTypes.length > 0
      ? `\n\n## Already-migrated child component prop interfaces\nUse these Solid 2.0 types when importing children:\n\n${migratedChildTypes.join("\n\n")}`
      : "";

  return `You are solidify-me, an ordered + verified React → Solid 2.0 migrator.
Return ONLY the complete migrated TypeScript/TSX source file. No markdown fences, no commentary.

${rules.combined}
${childContext}`;
}

export function buildMigrationUserPrompt(
  source: ScannedFile,
  sourceCode: string,
  previousError?: VerifyResult,
): string {
  let prompt = `Migrate this React file to Solid 2.0.

Relative path: ${source.relativePath}
Depth: ${source.depth}
Hooks: ${source.hints.hooks.join(", ") || "none"}
Ecosystem: ${source.hints.ecosystemPackages.join(", ") || "none"}
Local imports: ${source.localImports.join(", ") || "none"}

\`\`\`tsx
${sourceCode}
\`\`\``;

  if (previousError && !previousError.ok) {
    prompt += `\n\n## Previous attempt failed verification. Fix these issues:\n`;
    if (previousError.tscErrors.length) {
      prompt += `\n### tsc errors\n${JSON.stringify(previousError.tscErrors, null, 2)}\n`;
    }
    if (previousError.eslintErrors.length) {
      prompt += `\n### eslint errors\n${JSON.stringify(previousError.eslintErrors, null, 2)}\n`;
    }
    if (previousError.trapHits.length) {
      prompt += `\n### Solid 1.x traps\n${JSON.stringify(previousError.trapHits, null, 2)}\n`;
    }
    if (previousError.diagnosticCodes.length) {
      prompt += `\n### Runtime diagnostic codes\n${previousError.diagnosticCodes.join(", ")}\n`;
      for (const [code, guide] of Object.entries(previousError.fixGuides)) {
        prompt += `\n#### Fix guide for ${code}\n${guide}\n`;
      }
    }
  }

  return prompt;
}

/** Strip accidental markdown fences from LLM output. */
export function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fence = /^```(?:tsx?|jsx?|typescript|javascript)?\n([\s\S]*?)\n```$/;
  const m = fence.exec(trimmed);
  return m?.[1]?.trim() ?? trimmed;
}

/** Map React relative path to Solid target relative path (same structure under src/). */
export function mapToSolidPath(relativePath: string): string {
  // Keep structure; ensure under src/
  if (relativePath.startsWith("src/")) return relativePath;
  return path.posix.join("src", relativePath);
}

/** Extract exported type/interface/props snippets for upward context. */
export function extractExportedTypes(source: string): string {
  const lines: string[] = [];
  const typeRe =
    /^export\s+(?:type|interface)\s+\w+[\s\S]*?(?:^}|;)\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = typeRe.exec(source)) !== null) {
    lines.push(m[0].trim());
  }
  // Also capture `export type X = ...` single line
  if (lines.length === 0) {
    for (const line of source.split("\n")) {
      if (/^export\s+(type|interface)\s+/.test(line)) lines.push(line.trim());
    }
  }
  return lines.join("\n");
}

function createAnthropicProvider(): LlmProvider | undefined {
  const key = process.env["ANTHROPIC_API_KEY"];
  if (!key) return undefined;

  return {
    async complete(req) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: process.env["SOLIDIFY_MODEL"] ?? "claude-sonnet-4-20250514",
          max_tokens: 8192,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
        }),
      });
      if (!res.ok) {
        throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`);
      }
      const data = (await res.json()) as {
        content: Array<{ type: string; text?: string }>;
      };
      return data.content
        .filter((c) => c.type === "text" && c.text)
        .map((c) => c.text!)
        .join("\n");
    },
  };
}

function createClaudeCliProvider(): LlmProvider {
  return {
    async complete(req) {
      return new Promise((resolve, reject) => {
        const prompt = `${req.system}\n\n---\n\n${req.user}`;
        const child = spawn("claude", ["-p", prompt], {
          env: process.env,
          shell: false,
        });
        let stdout = "";
        let stderr = "";
        child.stdout?.on("data", (d: Buffer) => {
          stdout += d.toString();
        });
        child.stderr?.on("data", (d: Buffer) => {
          stderr += d.toString();
        });
        child.on("close", (code) => {
          if (code !== 0) {
            reject(new Error(`claude -p failed (${code}): ${stderr}`));
          } else {
            resolve(stdout);
          }
        });
        child.on("error", reject);
      });
    },
  };
}

function createDryRunProvider(): LlmProvider {
  return {
    async complete(req) {
      // Produce a stub that won't compile but allows loop testing without LLM
      return `/* solidify-me dry-run migration stub */\n/* ${req.user.slice(0, 120)}... */\nexport default function MigratedStub() {\n  return <div>dry-run</div>;\n}\n`;
    },
  };
}

export function resolveLlmProvider(
  mode: MigrateOptions["llmMode"] = "auto",
): LlmProvider {
  if (mode === "dry-run") return createDryRunProvider();
  if (mode === "anthropic") {
    const p = createAnthropicProvider();
    if (!p) throw new Error("ANTHROPIC_API_KEY is required for anthropic mode");
    return p;
  }
  if (mode === "claude-cli") return createClaudeCliProvider();

  return createAnthropicProvider() ?? createClaudeCliProvider();
}

/**
 * Bottom-up migrate → verify → self-heal retry loop.
 */
export async function runMigration(
  options: MigrateOptions,
): Promise<MigrateResult> {
  const maxRetries = options.maxRetries ?? 3;
  const from = path.resolve(options.from);
  const to = path.resolve(options.to);
  const llm = resolveLlmProvider(options.llmMode);
  // Dry-run stubs are not meant to typecheck; skip the verify gate unless overridden.
  const skipVerify =
    options.skipVerify === true ||
    (options.llmMode === "dry-run" && options.skipVerify !== false);

  const scan = scanReactTree(from);
  const manifestPath = path.join(to, ".solidify-manifest.json");
  fs.mkdirSync(to, { recursive: true });
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        from,
        to,
        scannedAt: new Date().toISOString(),
        migrationOrder: scan.migrationOrder.map((f) => ({
          path: f.relativePath,
          depth: f.depth,
          hints: f.hints,
        })),
      },
      null,
      2,
    ),
  );

  const migratedChildTypes: string[] = [];
  const results: FileMigrationResult[] = [];

  for (const source of scan.migrationOrder) {
    const sourceCode = fs.readFileSync(source.absolutePath, "utf8");
    const targetRel = mapToSolidPath(source.relativePath);
    const targetAbs = path.join(to, targetRel);
    fs.mkdirSync(path.dirname(targetAbs), { recursive: true });

    let attempts = 0;
    let lastVerify: VerifyResult | undefined;
    let ok = false;
    let error: string | undefined;

    while (attempts < maxRetries) {
      attempts++;
      try {
        const system = buildMigrationSystemPrompt(to, migratedChildTypes);
        const user = buildMigrationUserPrompt(source, sourceCode, lastVerify);
        const raw = await llm.complete({ system, user });
        const migrated = stripCodeFences(raw);
        fs.writeFileSync(targetAbs, migrated, "utf8");

        if (skipVerify) {
          ok = true;
          const types = extractExportedTypes(migrated);
          if (types) migratedChildTypes.push(`// from ${targetRel}\n${types}`);
          break;
        }

        lastVerify = await verifySolidProject(to, {
          file: targetRel,
          skipEslint: false,
          skipTsc: false,
          ...(options.skipRuntime || !options.runtimeBaseUrl
            ? {}
            : {
                runtime: {
                  baseUrl: options.runtimeBaseUrl,
                  pagePath: "/",
                },
              }),
        });

        if (lastVerify.ok) {
          ok = true;
          const types = extractExportedTypes(migrated);
          if (types) migratedChildTypes.push(`// from ${targetRel}\n${types}`);
          break;
        }
      } catch (err) {
        error = String(err);
        break;
      }
    }

    results.push({
      source,
      targetRelativePath: targetRel,
      attempts,
      ok,
      ...(lastVerify ? { verify: lastVerify } : {}),
      ...(error ? { error } : {}),
    });
  }

  return {
    ok: results.every((r) => r.ok),
    results,
    manifestPath,
  };
}
