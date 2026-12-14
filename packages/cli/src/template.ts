import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Resolve the solid2-vite-tailwind template (bundled with CLI, or monorepo). */
export function resolveTemplateDir(): string {
  const candidates = [
    // Published / built package: packages/cli/templates/...
    path.resolve(__dirname, "../templates/solid2-vite-tailwind"),
    // Dev from dist/: packages/cli/dist → ../../templates (repo root)
    path.resolve(__dirname, "../../templates/solid2-vite-tailwind"),
    // Dev from src/ during tests: packages/cli/src → ../../../templates
    path.resolve(__dirname, "../../../templates/solid2-vite-tailwind"),
    path.resolve(process.cwd(), "templates/solid2-vite-tailwind"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(
    "Could not find templates/solid2-vite-tailwind. Reinstall @solidify-me/cli or run from the solidify-me monorepo.",
  );
}

export function copyDirSync(src: string, dest: string): void {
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
