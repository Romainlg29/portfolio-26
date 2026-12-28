import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAllBlack, judgePicture } from "@/shell/isBlank";

const reload = vi.fn<() => void>();
const leaveBrokenHangar = vi.fn<() => Promise<void>>(() => Promise.resolve());
const kept = new Map<string, string>();
let view = "hangar";

vi.mock("@/shell/view", () => ({
  leaveBrokenHangar,
  viewOf: () => view,
}));
vi.mock("@/stats/record", () => ({ record: () => {} }));

/** As a page that has just opened. */
const open = (search = "") => {
  vi.resetModules();
  vi.stubGlobal("location", { search, reload });

  return import("@/shell/fallback");
};

beforeEach(() => {
  view = "hangar";
  kept.clear();
  reload.mockClear();
  leaveBrokenHangar.mockClear();
  vi.stubGlobal("document", { documentElement: {} });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a renderer that shows nothing", () => {
  it("gives way to WebGL, then to the text, and never in a loop", async () => {
    const first = await open();

    expect(first.isWebGLAsked()).toBe(false);
    first.leaveRenderer("black", false);
    first.leaveRenderer("lost", false);
    expect(reload).toHaveBeenCalledTimes(1);

    const second = await open();

    expect(second.isWebGLAsked()).toBe(true);
    second.leaveRenderer("black", true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(leaveBrokenHangar).toHaveBeenCalledTimes(1);
  });

  it("gives way to the text at once where nothing can be kept", async () => {
    vi.stubGlobal("sessionStorage", null);

    const { leaveRenderer } = await open();

    leaveRenderer("black", false);
    expect(reload).not.toHaveBeenCalled();
    expect(leaveBrokenHangar).toHaveBeenCalledTimes(1);
  });

  it("is left alone once the text is shown", async () => {
    const { leaveRenderer } = await open();

    view = "text";
    leaveRenderer("lost", false);
    expect(reload).not.toHaveBeenCalled();
    expect(leaveBrokenHangar).not.toHaveBeenCalled();
  });
});

describe("a black picture", () => {
  const black = { isBlack: true, isLast: true, isWebGL: false };

  it("is drawn again before it is judged", () => {
    expect(judgePicture({ ...black, isLast: false })).toBe("again");
  });

  it("is broken in WebGPU, and no reason to leave WebGL", () => {
    expect(judgePicture(black)).toBe("broken");
    expect(judgePicture({ ...black, isWebGL: true })).toBe("good");
  });

  it("is one without any light, whatever its alpha", () => {
    expect(isAllBlack(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]))).toBe(
      true,
    );
    expect(isAllBlack(new Uint8ClampedArray([0, 0, 0, 255, 0, 3, 0, 0]))).toBe(
      false,
    );
  });
});
