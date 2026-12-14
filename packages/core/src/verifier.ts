import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  extractDiagnosticFixGuide,
  findSolid1xTraps,
  loadSolidSkills,
  type TrapHit,
} from "./rules.js";

export interface TscError {
  file?: string;
  line?: number;
  column?: number;
  code: string;
  message: string;
  raw: string;
}

export interface EslintError {
  filePath: string;
  line: number;
  column: number;
  ruleId: string | null;
  severity: number;
  message: string;
}

export interface SolidRuntimeDiagnostic {
  code: string;
  message: string;
  raw: unknown;
}

export interface VerifyResult {
  ok: boolean;
  projectDir: string;
  tscErrors: TscError[];
  eslintErrors: EslintError[];
  diagnosticCodes: string[];
  runtimeDiagnostics: SolidRuntimeDiagnostic[];
  trapHits: TrapHit[];
  fixGuides: Record<string, string>;
  stdout: string;
  stderr: string;
}

export interface VerifyOptions {
  /** Limit checks to a single relative file path. */
  file?: string;
  /** Skip eslint. */
  skipEslint?: boolean;
  /** Skip tsc. */
  skipTsc?: boolean;
  /** Run Playwright against Vite diagnostics endpoint. */
  runtime?: RuntimeVerifyOptions;
  /** Command timeout ms. */
  timeoutMs?: number;
}

export interface RuntimeVerifyOptions {
  /** Base URL of the Solid Vite dev server, e.g. http://localhost:5173 */
  baseUrl: string;
  /** Optional path to open before begin/end, e.g. / */
  pagePath?: string;
  /** Interaction callback name — reserved for future; currently navigates only. */
  interactionMs?: number;
}

function runCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      shell: false,
      env: process.env,
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, timeoutMs);

    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString();
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: stderr + String(err) });
    });
  });
}

/** Parse `tsc --noEmit --pretty false` output. */
export function parseTscOutput(output: string): TscError[] {
  const errors: TscError[] = [];
  // file(line,col): error TSxxxx: message
  const re =
    /^(.+?)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+(.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(output)) !== null) {
    const err: TscError = {
      code: m[4]!,
      message: m[5]!,
      raw: m[0],
      line: Number(m[2]),
      column: Number(m[3]),
    };
    if (m[1]) err.file = m[1];
    errors.push(err);
  }

  // Also catch errors without file location
  if (errors.length === 0 && /error TS\d+/i.test(output)) {
    for (const line of output.split("\n")) {
      const bare = /error\s+(TS\d+):\s+(.+)/i.exec(line);
      if (bare) {
        errors.push({
          code: bare[1]!,
          message: bare[2]!,
          raw: line,
        });
      }
    }
  }
  return errors;
}

/** Parse eslint JSON output. */
export function parseEslintJson(output: string): EslintError[] {
  try {
    const data = JSON.parse(output) as Array<{
      filePath: string;
      messages: Array<{
        line: number;
        column: number;
        ruleId: string | null;
        severity: number;
        message: string;
      }>;
    }>;
    const errors: EslintError[] = [];
    for (const file of data) {
      for (const msg of file.messages) {
        if (msg.severity >= 2) {
          errors.push({
            filePath: file.filePath,
            line: msg.line,
            column: msg.column,
            ruleId: msg.ruleId,
            severity: msg.severity,
            message: msg.message,
          });
        }
      }
    }
    return errors;
  } catch {
    return [];
  }
}

/** Extract [SOLID_*] / [STRICT_*] / [REACTIVE_*] codes from text. */
export function extractDiagnosticCodes(text: string): string[] {
  const codes = new Set<string>();
  const re = /\[((?:SOLID_|STRICT_|REACTIVE_)[A-Z0-9_]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    codes.add(m[1]!);
  }
  return [...codes];
}

/** Minimal Playwright surface used by the runtime gate (optional peer). */
interface PlaywrightPage {
  on(event: string, handler: (...args: unknown[]) => void): void;
  goto(url: string, opts?: { waitUntil?: string }): Promise<unknown>;
  evaluate<T>(fn: (arg: string) => Promise<T> | T, arg: string): Promise<T>;
  waitForTimeout(ms: number): Promise<void>;
  close(): Promise<void>;
}

interface PlaywrightBrowser {
  newPage(): Promise<PlaywrightPage>;
  close(): Promise<void>;
}

interface PlaywrightModule {
  chromium: { launch(opts: { headless: boolean }): Promise<PlaywrightBrowser> };
}

/**
 * Call Solid 2.0 native diagnostics endpoint via Playwright.
 * Sends POST /__solid/diagnostics {"method":"begin"} then {"method":"end"}.
 */
export async function runRuntimeDiagnostics(
  options: RuntimeVerifyOptions,
): Promise<{
  diagnostics: SolidRuntimeDiagnostic[];
  codes: string[];
  error?: string;
}> {
  let playwright: PlaywrightModule;
  try {
    playwright = (await import("playwright")) as unknown as PlaywrightModule;
  } catch {
    return {
      diagnostics: [],
      codes: [],
      error:
        "playwright is not installed; skip runtime diagnostics or add it as a dependency",
    };
  }

  const browser = await playwright.chromium.launch({ headless: true });
  const page = await browser.newPage();
  const collected: SolidRuntimeDiagnostic[] = [];
  const pagePath = options.pagePath ?? "/";
  const base = options.baseUrl.replace(/\/$/, "");

  page.on("console", (...args: unknown[]) => {
    const msg = args[0] as { text: () => string };
    const text = msg.text();
    for (const code of extractDiagnosticCodes(text)) {
      collected.push({ code, message: text, raw: { type: "console", text } });
    }
  });
  page.on("pageerror", (...args: unknown[]) => {
    const text = String(args[0]);
    for (const code of extractDiagnosticCodes(text)) {
      collected.push({ code, message: text, raw: { type: "pageerror", text } });
    }
  });

  try {
    await page.goto(`${base}${pagePath}`, { waitUntil: "networkidle" });

    const beginRes = await page.evaluate(async (url: string) => {
      const res = await fetch(`${url}/__solid/diagnostics`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "begin" }),
      });
      return { status: res.status, body: await res.text() };
    }, base);

    if (beginRes.status >= 400) {
      collected.push({
        code: "DIAGNOSTICS_BEGIN_FAILED",
        message: `begin failed: ${beginRes.status} ${beginRes.body}`,
        raw: beginRes,
      });
    }

    await page.waitForTimeout(options.interactionMs ?? 500);

    const endRes = await page.evaluate(async (url: string) => {
      const res = await fetch(`${url}/__solid/diagnostics`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "end" }),
      });
      const text = await res.text();
      let json: unknown = text;
      try {
        json = JSON.parse(text);
      } catch {
        /* keep text */
      }
      return { status: res.status, body: text, json };
    }, base);

    // Parse diagnostics payload from end response
    const payload = endRes.json;
    if (payload && typeof payload === "object") {
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray((payload as { diagnostics?: unknown }).diagnostics)
          ? (payload as { diagnostics: unknown[] }).diagnostics
          : [payload];

      for (const item of list) {
        const text = typeof item === "string" ? item : JSON.stringify(item);
        const codes = extractDiagnosticCodes(text);
        if (codes.length === 0 && item && typeof item === "object") {
          const code =
            (item as { code?: string }).code ??
            (item as { name?: string }).name;
          if (code) {
            collected.push({
              code: String(code).replace(/^\[|\]$/g, ""),
              message: text,
              raw: item,
            });
          }
        }
        for (const code of codes) {
          collected.push({ code, message: text, raw: item });
        }
      }
    } else {
      for (const code of extractDiagnosticCodes(endRes.body)) {
        collected.push({ code, message: endRes.body, raw: endRes });
      }
    }

    await browser.close();

    const codes = [
      ...new Set(
        collected
          .map((d) => d.code)
          .filter((c) => c !== "DIAGNOSTICS_BEGIN_FAILED"),
      ),
    ];

    return { diagnostics: collected, codes };
  } catch (err) {
    await browser.close().catch(() => undefined);
    return {
      diagnostics: collected,
      codes: extractDiagnosticCodes(String(err)),
      error: String(err),
    };
  }
}

/**
 * Run tsc + eslint (+ optional runtime diagnostics) against a Solid 2.0 project.
 */
export async function verifySolidProject(
  projectDir: string,
  options: VerifyOptions = {},
): Promise<VerifyResult> {
  const absolute = path.resolve(projectDir);
  const timeoutMs = options.timeoutMs ?? 120_000;
  const tscErrors: TscError[] = [];
  const eslintErrors: EslintError[] = [];
  let runtimeDiagnostics: SolidRuntimeDiagnostic[] = [];
  let diagnosticCodes: string[] = [];
  let stdout = "";
  let stderr = "";
  const trapHits: TrapHit[] = [];

  // Trap scan on file(s)
  const scanTargets: string[] = [];
  if (options.file) {
    scanTargets.push(path.join(absolute, options.file));
  } else {
    // Light trap scan of src/
    const srcDir = path.join(absolute, "src");
    if (fs.existsSync(srcDir)) {
      collectTsxFiles(srcDir, scanTargets);
    }
  }
  for (const file of scanTargets) {
    if (fs.existsSync(file)) {
      const source = fs.readFileSync(file, "utf8");
      trapHits.push(...findSolid1xTraps(source));
    }
  }

  if (!options.skipTsc) {
    const tscArgs = ["--noEmit", "--pretty", "false"];
    const tsc = await runCommand("npx", ["tsc", ...tscArgs], absolute, timeoutMs);
    stdout += tsc.stdout;
    stderr += tsc.stderr;
    tscErrors.push(...parseTscOutput(tsc.stdout + "\n" + tsc.stderr));
    // Fail closed: non-zero exit with no parseable diagnostics is still a failure
    if (tsc.code !== 0 && tscErrors.length === 0) {
      tscErrors.push({
        code: "TSC_FAILED",
        message: `tsc exited with code ${tsc.code}`,
        raw: `${tsc.stdout}\n${tsc.stderr}`.trim().slice(0, 4000),
      });
    }
  }

  if (!options.skipEslint) {
    const eslintTarget = options.file ?? "src";
    const eslint = await runCommand(
      "npx",
      ["eslint", eslintTarget, "--max-warnings=0", "-f", "json"],
      absolute,
      timeoutMs,
    );
    stdout += eslint.stdout;
    stderr += eslint.stderr;
    // eslint may print non-json on crash
    const jsonStart = eslint.stdout.indexOf("[");
    if (jsonStart >= 0) {
      eslintErrors.push(...parseEslintJson(eslint.stdout.slice(jsonStart)));
    }
    if (eslint.code !== 0 && eslintErrors.length === 0) {
      eslintErrors.push({
        filePath: absolute,
        line: 0,
        column: 0,
        ruleId: "eslint-failed",
        severity: 2,
        message: `eslint exited with code ${eslint.code}: ${eslint.stderr.slice(0, 500)}`,
      });
    }
  }

  if (options.runtime) {
    const runtime = await runRuntimeDiagnostics(options.runtime);
    runtimeDiagnostics = runtime.diagnostics;
    diagnosticCodes = runtime.codes;
    if (runtime.error) {
      stderr += `\n${runtime.error}`;
    }
  }

  // Build fix guides from reactivity-diagnostics skill
  const skills = loadSolidSkills(absolute);
  const fixGuides: Record<string, string> = {};
  if (skills.reactivityDiagnostics) {
    for (const code of diagnosticCodes) {
      const guide = extractDiagnosticFixGuide(
        skills.reactivityDiagnostics,
        code,
      );
      if (guide) fixGuides[code] = guide;
    }
  }

  const solidRuntimeFail = diagnosticCodes.some(
    (c) =>
      c.startsWith("SOLID_") ||
      c.startsWith("STRICT_") ||
      c.startsWith("REACTIVE_"),
  );

  const ok =
    tscErrors.length === 0 &&
    eslintErrors.length === 0 &&
    trapHits.length === 0 &&
    !solidRuntimeFail;

  return {
    ok,
    projectDir: absolute,
    tscErrors,
    eslintErrors,
    diagnosticCodes,
    runtimeDiagnostics,
    trapHits,
    fixGuides,
    stdout,
    stderr,
  };
}

function collectTsxFiles(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      collectTsxFiles(full, out);
    } else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
      out.push(full);
    }
  }
}
