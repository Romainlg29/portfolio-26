import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFix, FIXES } from "../vite/libraryFixes";

const PATHS = {
  stillGlass: "glisse/dist/index.js",
  quickPadding: "three/src/renderers/webgpu/utils/WebGPUAttributeUtils.js",
} as const satisfies Record<keyof typeof FIXES, string>;

describe("what is changed in the libraries", () => {
  it.each(Object.keys(FIXES) as (keyof typeof FIXES)[])(
    "is still there to be changed: %s",
    (name) => {
      const url = new URL(`../node_modules/${PATHS[name]}`, import.meta.url);
      const code = readFileSync(url, "utf8");

      expect(url.pathname).toMatch(FIXES[name].file);
      expect(applyFix(code, FIXES[name])).toContain(FIXES[name].after);
    },
  );

  it("stops the build when a library is another", () => {
    expect(() => applyFix("another version", FIXES.stillGlass)).toThrow(
      "no longer",
    );
  });
});
