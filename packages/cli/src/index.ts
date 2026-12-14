#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import {
  formatMigrationTable,
  getSolidRules,
  runParityCheck,
  scanReactTree,
  toManifest,
  verifySolidProject,
} from "@solidify-me/core";
import { runMigration } from "./runner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Resolve the solid2-vite-tailwind template directory from package layout. */
function resolveTemplateDir(): string {
  const candidates = [
    path.resolve(__dirname, "../../../templates/solid2-vite-tailwind"),
    path.resolve(__dirname, "../../templates/solid2-vite-tailwind"),
    path.resolve(process.cwd(), "templates/solid2-vite-tailwind"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(
    "Could not find templates/solid2-vite-tailwind. Run from the solidify-me monorepo or install the package correctly.",
  );
}

function copyDirSync(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      copyDirSync(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

const program = new Command();

program
  .name("solidify-me")
  .description(
    "Deterministic AI harness for migrating React + TypeScript + Vite UIs to Solid 2.0",
  )
  .version("0.1.0");

program
  .command("scan")
  .description("Scan a React src tree and print topological migration order")
  .argument("<reactSrcDir>", "Path to React source directory")
  .option("-j, --json", "Emit JSON manifest only", false)
  .option("-o, --out <file>", "Write manifest JSON to file")
  .action((reactSrcDir: string, opts: { json?: boolean; out?: string }) => {
    const result = scanReactTree(path.resolve(reactSrcDir));
    const manifest = toManifest(result);

    if (opts.out) {
      fs.writeFileSync(opts.out, JSON.stringify(manifest, null, 2));
      console.error(`Wrote manifest to ${opts.out}`);
    }

    if (opts.json) {
      console.log(JSON.stringify(manifest, null, 2));
    } else {
      console.log(formatMigrationTable(result));
      console.log(
        `\n${result.files.length} file(s), max depth ${Math.max(0, ...result.files.map((f) => f.depth))}`,
      );
    }
  });

program
  .command("init-target")
  .description(
    "Copy the Solid 2.0 + Vite + Tailwind v4 starter into a target directory",
  )
  .argument("<targetDir>", "Destination directory for the Solid 2.0 project")
  .option("-f, --force", "Overwrite existing non-empty directory", false)
  .action((targetDir: string, opts: { force?: boolean }) => {
    const dest = path.resolve(targetDir);
    if (fs.existsSync(dest) && fs.readdirSync(dest).length > 0 && !opts.force) {
      console.error(
        `Target ${dest} is not empty. Use --force to overwrite.`,
      );
      process.exitCode = 1;
      return;
    }
    const template = resolveTemplateDir();
    copyDirSync(template, dest);
    console.log(`Initialized Solid 2.0 target at ${dest}`);
    console.log(`Next: cd ${dest} && npm install && npm run dev`);
  });

program
  .command("migrate")
  .description(
    "Bottom-up migrate React → Solid 2.0 with verify/self-heal retries",
  )
  .requiredOption("--from <reactSrcDir>", "React source directory")
  .requiredOption("--to <solidProjectDir>", "Solid 2.0 project directory")
  .option("--max-retries <n>", "Max LLM repair attempts per file", "3")
  .option(
    "--llm <mode>",
    "LLM backend: auto | anthropic | claude-cli | dry-run",
    "auto",
  )
  .option("--runtime-url <url>", "Vite dev server URL for /__solid/diagnostics")
  .option("--skip-runtime", "Skip Playwright runtime diagnostics gate", false)
  .action(
    async (opts: {
      from: string;
      to: string;
      maxRetries: string;
      llm: "auto" | "anthropic" | "claude-cli" | "dry-run";
      runtimeUrl?: string;
      skipRuntime?: boolean;
    }) => {
      const result = await runMigration({
        from: opts.from,
        to: opts.to,
        maxRetries: Number(opts.maxRetries) || 3,
        llmMode: opts.llm,
        skipRuntime: Boolean(opts.skipRuntime),
        ...(opts.runtimeUrl ? { runtimeBaseUrl: opts.runtimeUrl } : {}),
      });

      for (const r of result.results) {
        const status = r.ok ? "OK" : "FAIL";
        console.log(
          `[${status}] depth=${r.source.depth} ${r.source.relativePath} → ${r.targetRelativePath} (attempts=${r.attempts})`,
        );
        if (!r.ok && r.verify) {
          console.log(
            `  tsc=${r.verify.tscErrors.length} eslint=${r.verify.eslintErrors.length} traps=${r.verify.trapHits.length} diagnostics=${r.verify.diagnosticCodes.join(",") || "none"}`,
          );
        }
        if (r.error) console.log(`  error: ${r.error}`);
      }

      console.log(`\nManifest: ${result.manifestPath}`);
      if (!result.ok) process.exitCode = 1;
    },
  );

program
  .command("verify")
  .description("Run tsc + eslint (+ optional runtime diagnostics) on a Solid project")
  .argument("<solidProjectDir>", "Solid 2.0 project directory")
  .option("--file <relativePath>", "Limit checks to one file")
  .option("--runtime-url <url>", "Enable /__solid/diagnostics via Playwright")
  .option("--skip-eslint", "Skip eslint", false)
  .option("--skip-tsc", "Skip tsc", false)
  .action(
    async (
      solidProjectDir: string,
      opts: {
        file?: string;
        runtimeUrl?: string;
        skipEslint?: boolean;
        skipTsc?: boolean;
      },
    ) => {
      const result = await verifySolidProject(path.resolve(solidProjectDir), {
        ...(opts.file ? { file: opts.file } : {}),
        skipEslint: Boolean(opts.skipEslint),
        skipTsc: Boolean(opts.skipTsc),
        ...(opts.runtimeUrl
          ? { runtime: { baseUrl: opts.runtimeUrl } }
          : {}),
      });

      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    },
  );

program
  .command("rules")
  .description("Print combined Solid 2.0 rules (+ skills from a project if given)")
  .argument("[solidProjectDir]", "Optional project with solid-js installed")
  .action((solidProjectDir?: string) => {
    const bundle = getSolidRules(
      solidProjectDir ? path.resolve(solidProjectDir) : undefined,
    );
    console.log(bundle.combined);
    if (bundle.skills.loadedFrom.length) {
      console.error(
        `\nLoaded skills from:\n${bundle.skills.loadedFrom.map((p) => `  - ${p}`).join("\n")}`,
      );
    }
  });

program
  .command("parity")
  .description("Playwright visual & DOM parity between React and Solid URLs")
  .requiredOption("--react-url <url>", "Baseline React app URL")
  .requiredOption("--solid-url <url>", "Migrated Solid app URL")
  .option("--out <dir>", "Output directory for screenshots", ".solidify-parity")
  .action(
    async (opts: { reactUrl: string; solidUrl: string; out: string }) => {
      const result = await runParityCheck({
        reactUrl: opts.reactUrl,
        solidUrl: opts.solidUrl,
        outDir: opts.out,
      });
      console.log(result.summary);
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    },
  );

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
