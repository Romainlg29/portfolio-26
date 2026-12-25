import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeError, openAgain, takeFirstReason } from "@/dogfight/failure";
import { isMouseTaken } from "@/dogfight/input/MouseLook";

const replace = vi.fn<(address: URL) => void>();
const kept = new Map<string, string>();

const openAt = (href: string): void => {
  vi.stubGlobal("location", { href, replace });
};

beforeEach(() => {
  kept.clear();
  replace.mockClear();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a dogfight that breaks", () => {
  it("is tried once more in WebGL, and remembers why", async () => {
    openAt("https://site.test/dogfight/?from=hangar");
    expect(await openAgain(new Error("no picture"))).toBe(true);
    expect(String(replace.mock.calls[0]![0])).toBe(
      "https://site.test/dogfight/?from=hangar&renderer=webgl",
    );

    openAt("https://site.test/dogfight/?renderer=webgl");
    expect(await openAgain(new Error("nor here"))).toBe(false);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(takeFirstReason()).toContain("no picture");
    expect(takeFirstReason()).toBeNull();
  });

  it("says where, by the file and its line", () => {
    const error = new TypeError("x is not a function");

    error.stack = "letGo@https://site.test/assets/index-BtOs.js:2:6684\nask@";
    expect(describeError(error)).toBe(
      "TypeError: x is not a function index-BtOs.js:2:6684",
    );
    expect(describeError(null)).toBe("null");
  });
});

describe("the mouse", () => {
  it("is not taken where a browser has never heard of that, as an iPhone", () => {
    vi.stubGlobal("document", {});
    expect(isMouseTaken()).toBe(false);

    vi.stubGlobal("document", { pointerLockElement: null });
    expect(isMouseTaken()).toBe(false);

    vi.stubGlobal("document", { pointerLockElement: {} });
    expect(isMouseTaken()).toBe(true);
  });
});
