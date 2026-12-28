import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useControllers } from "@/deck/controllers";
import { pressBoard, useDeck } from "@/deck/useDeck";
import { useHeadset } from "@/headset/useHeadset";

const kept = new Map<string, string>();
const now = vi.fn<() => number>();

/** As a page that has just opened. */
const open = () => {
  vi.resetModules();
  now.mockReturnValue(0);

  return import("@/shell/retry");
};

beforeEach(() => {
  kept.clear();
  vi.stubGlobal("performance", { now });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a hangar that broke", () => {
  it("is opened again once, and not twice in a row", async () => {
    const first = await open();

    expect(first.mayRetry()).toBe(true);

    const second = await open();

    second.noteShown();
    expect(second.mayRetry()).toBe(false);
  });

  it("is opened again each time that it had worked for a while", async () => {
    const first = await open();

    first.mayRetry();

    const second = await open();

    second.noteShown();
    now.mockReturnValue(30_000);
    expect(second.mayRetry()).toBe(true);
  });

  it("is given up at once where nothing can be kept", async () => {
    vi.stubGlobal("sessionStorage", null);

    const { mayRetry } = await open();

    expect(mayRetry()).toBe(false);
  });
});

describe("the menu's page of controls, on the jet's screen in a headset", () => {
  const assign = vi.fn<(url: string) => void>();

  beforeEach(() => {
    assign.mockClear();
    vi.stubGlobal("location", { assign });
    useHeadset.setState({ isOpen: true });
  });
  afterEach(() => {
    useHeadset.setState({ isOpen: false });
    useControllers.setState({ shown: null });
  });

  it("is shown there, as going to the dogfight's page would end VR", () => {
    pressBoard("tab-keys");

    expect(useControllers.getState().shown).toBe("hangar");
    expect(useDeck.getState().isLeaving).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("turns to its other parts, and is shut again", () => {
    pressBoard("tab-keys");
    pressBoard("controllers-fighting");
    expect(useControllers.getState().shown).toBe("fighting");

    pressBoard("controllers-shut");
    expect(useControllers.getState().shown).toBeNull();
  });
});
