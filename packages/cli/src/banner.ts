/**
 * TTY-only startup banner. Never print on pipes/CI JSON or MCP stdio.
 */

export const CLI_VERSION = "0.1.0";
export const CLI_TAGLINE =
  "Ordered + verified React → Solid 2.0 migration harness (alpha)";

const ANSI = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  green: "\x1b[32m",
  white: "\x1b[37m",
} as const;

/** Fixed block logo — no figlet dependency. */
const LOGO_LINES = [
  " ____        _ _     _ _  __       __  __      ",
  "/ ___|  ___ | (_) __| (_)/ _|_   _|  \\/  | ___ ",
  "\\___ \\ / _ \\| | |/ _` | | |_| | | | |\\/| |/ _ \\",
  " ___) | (_) | | | (_| | |  _| |_| | |  | |  __/",
  "|____/ \\___/|_|_|\\__,_|_|_|  \\__, |_|  |_|\\___|",
  "                            |___/              ",
] as const;

/** Cyan → emerald RGB stops (one per logo line). */
const LOGO_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [34, 211, 238],
  [45, 212, 191],
  [52, 211, 153],
  [74, 222, 128],
  [34, 197, 94],
  [22, 163, 74],
];

export function isInteractiveTty(
  stdout: NodeJS.WriteStream = process.stdout,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env["NO_COLOR"] != null && env["NO_COLOR"] !== "") return false;
  if (env["CI"] === "true" || env["CI"] === "1") return false;
  if (env["SOLIDIFY_NO_BANNER"] === "1") return false;
  return Boolean(stdout.isTTY);
}

function fgTrueColor(r: number, g: number, b: number): string {
  return `\x1b[38;2;${r};${g};${b}m`;
}

function colorizeLogoLine(
  line: string,
  index: number,
  useColor: boolean,
): string {
  if (!useColor) return line;
  const rgb = LOGO_RGB[index] ?? LOGO_RGB[0]!;
  return `${ANSI.bold}${fgTrueColor(rgb[0], rgb[1], rgb[2])}${line}${ANSI.reset}`;
}

/** Render banner text (no side effects). */
export function renderBanner(opts?: {
  version?: string;
  tagline?: string;
  color?: boolean;
}): string {
  const version = opts?.version ?? CLI_VERSION;
  const tagline = opts?.tagline ?? CLI_TAGLINE;
  const useColor = opts?.color ?? true;

  const logo = LOGO_LINES.map((l, i) => colorizeLogoLine(l, i, useColor)).join(
    "\n",
  );
  const name = useColor
    ? `${ANSI.bold}${ANSI.white}solidify-me${ANSI.reset}`
    : "solidify-me";
  const meta = useColor
    ? `${name}  ${ANSI.dim}v${version}${ANSI.reset}  ${ANSI.green}${tagline}${ANSI.reset}`
    : `${name}  v${version}  ${tagline}`;

  return `${logo}\n${meta}\n`;
}

/** Print banner to stderr when stdout is an interactive TTY. */
export function printBannerIfTty(
  stream: NodeJS.WriteStream = process.stderr,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!isInteractiveTty(process.stdout, env)) return false;
  const useColor = env["FORCE_COLOR"] !== "0" && env["NO_COLOR"] == null;
  stream.write(renderBanner({ color: useColor }));
  return true;
}
