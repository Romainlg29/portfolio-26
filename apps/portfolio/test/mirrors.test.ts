import { describe, expect, it } from "vitest";
import { needsMirror, partUnder } from "@/shell/mirror/mirrors";

const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const CHROME =
  "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36";

describe("the picture behind the glass", () => {
  it("is copied for the browsers that cannot bend it, Chrome on an iPhone too", () => {
    expect(needsMirror(SAFARI)).toBe(true);
    expect(needsMirror(SAFARI.replace("Version/26.1", "CriOS/146.0"))).toBe(
      true,
    );
    expect(needsMirror(CHROME)).toBe(false);
  });

  it("is what lies right under a strip, whatever the picture's fineness", () => {
    const shown = { left: 10, top: 20, width: 400, height: 800 };
    const strip = { left: 10, top: 720, width: 400, height: 100 };

    expect(partUnder(strip, shown, { width: 800, height: 1600 })).toEqual([
      0, 1400, 800, 200,
    ]);
    expect(partUnder(shown, shown, { width: 300, height: 700 })).toEqual([
      0, 0, 300, 700,
    ]);
  });
});
