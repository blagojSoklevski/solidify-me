import path from "node:path";
import fs from "node:fs";

export interface ParityViewport {
  name: string;
  width: number;
  height: number;
}

export interface ParityOptions {
  reactUrl: string;
  solidUrl: string;
  /** Output directory for screenshots and snapshots. */
  outDir?: string;
  viewports?: ParityViewport[];
  /** Pixel diff threshold 0–1 for screenshot comparison. */
  threshold?: number;
  pagePath?: string;
}

export interface ViewportParityResult {
  viewport: ParityViewport;
  screenshotDiffPixels: number;
  screenshotDiffRatio: number;
  reactScreenshot: string;
  solidScreenshot: string;
  diffScreenshot?: string;
  reactDom: string;
  solidDom: string;
  domEqual: boolean;
  styleMismatches: StyleMismatch[];
}

export interface StyleMismatch {
  selector: string;
  property: string;
  reactValue: string;
  solidValue: string;
}

export interface ParityResult {
  ok: boolean;
  viewports: ViewportParityResult[];
  summary: string;
}

export const DEFAULT_VIEWPORTS: ParityViewport[] = [
  { name: "desktop", width: 1280, height: 720 },
  { name: "mobile", width: 390, height: 844 },
];

const STYLE_PROPS = [
  "display",
  "color",
  "backgroundColor",
  "fontSize",
  "fontWeight",
  "padding",
  "margin",
  "width",
  "height",
  "borderRadius",
] as const;

interface PlaywrightPage {
  goto(url: string, opts?: { waitUntil?: string }): Promise<unknown>;
  screenshot(opts: { path: string; fullPage?: boolean }): Promise<Buffer>;
  evaluate<T>(fn: (...args: never[]) => T, arg?: unknown): Promise<T>;
  close(): Promise<void>;
}

interface PlaywrightBrowser {
  newPage(opts?: {
    viewport?: { width: number; height: number };
  }): Promise<PlaywrightPage>;
  close(): Promise<void>;
}

interface PlaywrightModule {
  chromium: { launch(opts: { headless: boolean }): Promise<PlaywrightBrowser> };
}

/**
 * Capture screenshots + DOM snapshots from React and Solid URLs and diff them.
 * Requires optional peer dependency `playwright`.
 */
export async function runParityCheck(
  options: ParityOptions,
): Promise<ParityResult> {
  let playwright: PlaywrightModule;
  try {
    playwright = (await import("playwright")) as unknown as PlaywrightModule;
  } catch {
    return {
      ok: false,
      viewports: [],
      summary:
        "playwright is not installed; install it to run visual/DOM parity checks",
    };
  }

  const outDir = path.resolve(options.outDir ?? ".solidify-parity");
  fs.mkdirSync(outDir, { recursive: true });
  const viewports = options.viewports ?? DEFAULT_VIEWPORTS;
  const threshold = options.threshold ?? 0.1;
  const pagePath = options.pagePath ?? "/";

  const browser = await playwright.chromium.launch({ headless: true });
  const results: ViewportParityResult[] = [];

  try {
    for (const vp of viewports) {
      const reactPage = await browser.newPage({
        viewport: { width: vp.width, height: vp.height },
      });
      const solidPage = await browser.newPage({
        viewport: { width: vp.width, height: vp.height },
      });

      const reactUrl = joinUrl(options.reactUrl, pagePath);
      const solidUrl = joinUrl(options.solidUrl, pagePath);

      await reactPage.goto(reactUrl, { waitUntil: "networkidle" });
      await solidPage.goto(solidUrl, { waitUntil: "networkidle" });

      const reactShotPath = path.join(outDir, `${vp.name}-react.png`);
      const solidShotPath = path.join(outDir, `${vp.name}-solid.png`);
      const diffShotPath = path.join(outDir, `${vp.name}-diff.png`);

      await reactPage.screenshot({ path: reactShotPath, fullPage: true });
      await solidPage.screenshot({ path: solidShotPath, fullPage: true });

      const reactDom = await serializeDom(reactPage);
      const solidDom = await serializeDom(solidPage);
      const styleMismatches = await compareStyles(reactPage, solidPage);

      const { diffPixels, diffRatio, wroteDiff } = await diffScreenshots(
        reactShotPath,
        solidShotPath,
        diffShotPath,
      );

      const entry: ViewportParityResult = {
        viewport: vp,
        screenshotDiffPixels: diffPixels,
        screenshotDiffRatio: diffRatio,
        reactScreenshot: reactShotPath,
        solidScreenshot: solidShotPath,
        reactDom,
        solidDom,
        domEqual: normalizeDom(reactDom) === normalizeDom(solidDom),
        styleMismatches,
      };
      if (wroteDiff) entry.diffScreenshot = diffShotPath;
      results.push(entry);

      await reactPage.close();
      await solidPage.close();
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter(
    (r) => r.screenshotDiffRatio > threshold || !r.domEqual,
  );
  const ok = failed.length === 0;

  const summary = ok
    ? `Parity OK across ${results.length} viewport(s) (threshold=${threshold}).`
    : `Parity FAILED on ${failed.map((f) => f.viewport.name).join(", ")} (threshold=${threshold}).`;

  return { ok, viewports: results, summary };
}

function joinUrl(base: string, pagePath: string): string {
  const b = base.replace(/\/$/, "");
  if (!pagePath || pagePath === "/") return `${b}/`;
  return b + (pagePath.startsWith("/") ? pagePath : `/${pagePath}`);
}

async function serializeDom(page: PlaywrightPage): Promise<string> {
  // Browser-side function: typed loosely so Node libs do not need DOM.
  return page.evaluate((() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const doc = (globalThis as any).document;
    const walk = (el: { tagName: string; attributes: Iterable<{ name: string; value: string }>; children: Iterable<unknown>; getAttribute?: (n: string) => string | null }, depth: number): string => {
      if (depth > 20) return "";
      const tag = el.tagName.toLowerCase();
      if (["script", "style", "noscript"].includes(tag)) return "";
      const attrs = [...el.attributes]
        .filter((a) => !a.name.startsWith("data-") && a.name !== "style")
        .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
        .sort()
        .join(" ");
      const kids = [...el.children]
        .map((c) => walk(c as typeof el, depth + 1))
        .join("");
      return `<${tag}${attrs ? ` ${attrs}` : ""}>${kids}</${tag}>`;
    };
    return walk(doc.body, 0);
  }) as () => string);
}

function normalizeDom(dom: string): string {
  return dom.replace(/\s+/g, " ").trim();
}

async function compareStyles(
  reactPage: PlaywrightPage,
  solidPage: PlaywrightPage,
): Promise<StyleMismatch[]> {
  const selectors = await reactPage.evaluate((() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const doc = (globalThis as any).document;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const CSSEscape = (globalThis as any).CSS?.escape ?? ((s: string) => s);
    const out: string[] = [];
    doc.body
      .querySelectorAll("[id], [data-testid], h1, h2, button, a")
      .forEach((el: { id: string; tagName: string; getAttribute: (n: string) => string | null }, i: number) => {
        if (el.id) out.push(`#${CSSEscape(el.id)}`);
        else if (el.getAttribute("data-testid"))
          out.push(
            `[data-testid=${JSON.stringify(el.getAttribute("data-testid"))}]`,
          );
        else out.push(`${el.tagName.toLowerCase()}:nth-of-type(${i + 1})`);
      });
    return out.slice(0, 40);
  }) as () => string[]);

  const mismatches: StyleMismatch[] = [];
  for (const selector of selectors) {
    const reactStyles = await getComputed(reactPage, selector);
    const solidStyles = await getComputed(solidPage, selector);
    if (!reactStyles || !solidStyles) continue;
    for (const prop of STYLE_PROPS) {
      if (reactStyles[prop] !== solidStyles[prop]) {
        mismatches.push({
          selector,
          property: prop,
          reactValue: reactStyles[prop] ?? "",
          solidValue: solidStyles[prop] ?? "",
        });
      }
    }
  }
  return mismatches;
}

async function getComputed(
  page: PlaywrightPage,
  selector: string,
): Promise<Record<string, string> | null> {
  return page.evaluate(
    ((arg: { selector: string; props: string[] }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g = globalThis as any;
      const el = g.document.querySelector(arg.selector);
      if (!el) return null;
      const cs = g.getComputedStyle(el);
      const out: Record<string, string> = {};
      for (const p of arg.props) {
        const cssName = p.replace(/[A-Z]/g, (m: string) => `-${m.toLowerCase()}`);
        out[p] = cs.getPropertyValue(cssName) || cs[p] || "";
      }
      return out;
    }) as (arg: { selector: string; props: string[] }) => Record<string, string> | null,
    { selector, props: [...STYLE_PROPS] },
  );
}

/**
 * Minimal PNG byte-level diff without sharp/pixelmatch.
 * Exact pixel diffs can be swapped in by consumers later.
 */
async function diffScreenshots(
  reactPath: string,
  solidPath: string,
  diffPath: string,
): Promise<{ diffPixels: number; diffRatio: number; wroteDiff: boolean }> {
  const a = fs.readFileSync(reactPath);
  const b = fs.readFileSync(solidPath);

  if (a.equals(b)) {
    return { diffPixels: 0, diffRatio: 0, wroteDiff: false };
  }

  const maxLen = Math.max(a.length, b.length);
  let diffBytes = Math.abs(a.length - b.length);
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    if (a[i] !== b[i]) diffBytes++;
  }
  const diffRatio = maxLen === 0 ? 0 : diffBytes / maxLen;
  fs.copyFileSync(solidPath, diffPath);

  return {
    diffPixels: diffBytes,
    diffRatio,
    wroteDiff: true,
  };
}
