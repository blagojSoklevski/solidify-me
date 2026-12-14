import { describe, expect, it } from "vitest";
import {
  extractDiagnosticCodes,
  parseEslintJson,
  parseTscOutput,
} from "./verifier.js";

describe("parseTscOutput", () => {
  it("parses standard tsc errors", () => {
    const out = `src/App.tsx(10,5): error TS2322: Type 'string' is not assignable to type 'number'.
src/Button.tsx(3,1): error TS2304: Cannot find name 'foo'.`;
    const errors = parseTscOutput(out);
    expect(errors).toHaveLength(2);
    expect(errors[0]?.code).toBe("TS2322");
    expect(errors[0]?.line).toBe(10);
    expect(errors[1]?.file).toContain("Button.tsx");
  });
});

describe("parseEslintJson", () => {
  it("extracts error-severity messages", () => {
    const json = JSON.stringify([
      {
        filePath: "/proj/src/A.tsx",
        messages: [
          {
            line: 1,
            column: 2,
            ruleId: "solid/reactivity",
            severity: 2,
            message: "bad",
          },
          {
            line: 2,
            column: 1,
            ruleId: "no-console",
            severity: 1,
            message: "warn",
          },
        ],
      },
    ]);
    const errors = parseEslintJson(json);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.ruleId).toBe("solid/reactivity");
  });
});

describe("extractDiagnosticCodes", () => {
  it("finds SOLID/STRICT/REACTIVE codes", () => {
    const text =
      "oops [SOLID_STRICT_READ_UNTRACKED] and [REACTIVE_WRITE_IN_OWNED_SCOPE] done";
    expect(extractDiagnosticCodes(text)).toEqual([
      "SOLID_STRICT_READ_UNTRACKED",
      "REACTIVE_WRITE_IN_OWNED_SCOPE",
    ]);
  });
});
