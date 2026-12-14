import { describe, expect, it } from "vitest";
import { isInteractiveTty, renderBanner } from "./banner.js";

describe("renderBanner", () => {
  it("includes logo, version, and alpha tagline", () => {
    const text = renderBanner({ color: false });
    expect(text).toContain("solidify-me");
    expect(text).toContain("v0.1.0");
    expect(text).toContain("alpha");
    expect(text).toContain("Solid 2.0");
    expect(text).toContain("____");
  });

  it("omits ANSI when color is false", () => {
    expect(renderBanner({ color: false })).not.toContain("\x1b[");
  });

  it("uses truecolor gradient when color is true", () => {
    const text = renderBanner({ color: true });
    expect(text).toContain("\x1b[38;2;");
    expect(text).toContain("34;211;238");
  });
});


describe("isInteractiveTty", () => {
  it("is false when CI is set", () => {
    const fake = { isTTY: true } as NodeJS.WriteStream;
    expect(isInteractiveTty(fake, { CI: "true" })).toBe(false);
  });

  it("is false when SOLIDIFY_NO_BANNER=1", () => {
    const fake = { isTTY: true } as NodeJS.WriteStream;
    expect(isInteractiveTty(fake, { SOLIDIFY_NO_BANNER: "1" })).toBe(false);
  });

  it("is false when stdout is not a TTY", () => {
    const fake = { isTTY: false } as NodeJS.WriteStream;
    expect(isInteractiveTty(fake, {})).toBe(false);
  });
});
