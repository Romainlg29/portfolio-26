import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
const reload = vi.fn<() => void>();
const tellWhy = vi.fn<(error: unknown) => void>();

vi.mock("@/shell/mount", () => ({
  mountHangar: () => {
    throw new Error("No graphics");
  },
}));
vi.mock("@/shell/pageText", () => ({
  showTextOf: () => Promise.resolve(true),
}));
vi.mock("@/shell/tellWhy", () => ({ tellWhy }));
vi.mock("@/document/liveGlass", () => ({ wakeGlass: () => {} }));
vi.mock("@/stats/record", () => ({ record: () => {} }));

/** As a page that has just opened. */
const open = () => {
  vi.resetModules();

  return import("@/shell/view");
};

beforeEach(() => {
  kept.clear();
  reload.mockClear();
  tellWhy.mockClear();
  vi.stubGlobal("document", {
    documentElement: { dataset: {} },
    querySelector: () => ({}),
  });
  vi.stubGlobal("location", { pathname: "/", reload });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a hangar that breaks as it opens", () => {
  it("opens again once, then gives the text and says why", async () => {
    await (await open()).showView("hangar");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(tellWhy).not.toHaveBeenCalled();

    await (await open()).showView("hangar");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(tellWhy).toHaveBeenCalledTimes(1);
    expect(kept.get("chosen-view")).toBe("text");
  });
});
