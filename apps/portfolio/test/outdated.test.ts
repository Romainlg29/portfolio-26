import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMissingCode, reloadOutdated } from "@/shell/outdated";

const reload = vi.fn<() => void>();
const kept = new Map<string, string>();

const siteAnswers = (ok: boolean): void => {
  vi.stubGlobal("fetch", () => Promise.resolve({ ok }));
};

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000_000 });
  kept.clear();
  reload.mockClear();
  vi.stubGlobal("location", { href: "https://site.test/", reload });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  siteAnswers(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a site updated during the visit", () => {
  it("is known by what each browser says, and not by other faults", () => {
    for (const words of [
      "Importing a module script failed.",
      "Failed to fetch dynamically imported module: https://site.test/a.js",
      "error loading dynamically imported module: https://site.test/a.js",
      "Unable to preload CSS for /a.css",
    ]) {
      expect(isMissingCode(new TypeError(words))).toBe(true);
    }
    expect(isMissingCode(new Error("WebGL is not available"))).toBe(false);
  });

  it("is opened again, but never in a loop", async () => {
    expect(await reloadOutdated()).toBe(true);
    expect(await reloadOutdated()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(61_000);

    expect(await reloadOutdated()).toBe(true);
  });

  it("is left alone while it is away, without spending the one reload", async () => {
    siteAnswers(false);

    expect(await reloadOutdated()).toBe(false);

    siteAnswers(true);

    expect(await reloadOutdated()).toBe(true);
  });

  it("is left alone where nothing would stop a loop", async () => {
    vi.stubGlobal("sessionStorage", null);

    expect(await reloadOutdated()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
