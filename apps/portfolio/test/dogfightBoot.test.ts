import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelmetBoot, type Moment } from "@/dogfight/boot/HelmetBoot";
import { TEST_SECONDS, WAITS_AT_SECONDS } from "@/dogfight/boot/selfTest";
import type { Combat } from "@/dogfight/combat/Combat";
import { leaveLight, screenGlow } from "@/scene/leaveLight";

const FRAME = 1 / 60;
const SEEN: Moment = { isSeen: true, isLoading: false };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const putOn = ({
  battle = "dogfight",
  worn = null,
}: { battle?: string; worn?: object | null } = {}) => {
  const combat = {
    battle,
    head: { worn },
    view: null as { phase: string; seconds: number } | null,
    beReady: vi.fn<() => void>(),
  };
  const boot = new HelmetBoot(combat as unknown as Combat);
  const fly = (seconds: number, moment = SEEN): void => {
    for (let passed = 0; passed < seconds; passed += FRAME) {
      boot.advance(FRAME, FRAME, moment);
    }
  };

  return { boot, combat, fly };
};

/** How long the sky takes to come once the jets fly. */
const secondsToOpen = (worn: Parameters<typeof putOn>[0]): number => {
  const { boot, combat, fly } = putOn(worn);
  let seconds = 0;

  boot.start(false);
  combat.view = { phase: "live", seconds: 300 };
  while (boot.light.share < 1) {
    fly(FRAME / 2);
    seconds += FRAME;
  }

  return seconds;
};

describe("the visor before a fight", () => {
  it("is dark for as long as the jets hang still, and opens once they fly", () => {
    const { boot, combat, fly } = putOn();

    boot.start(false);
    combat.view = { phase: "countdown", seconds: 0.1 };
    fly(3);
    expect(boot.light.share).toBe(0);
    expect(boot.isTesting).toBe(true);

    combat.view = { phase: "live", seconds: 300 };
    fly(3);
    expect(boot.isTesting).toBe(false);
    expect(boot.light.share).toBe(1);
  });

  it("is lit while the pilot lays the display out, and dark again after it", () => {
    const { boot, combat, fly } = putOn();

    boot.start(false);
    combat.view = { phase: "countdown", seconds: 1 };
    fly(1, { ...SEEN, isArranging: true });
    expect(boot.light.share).toBe(1);
    expect(boot.isTesting).toBe(true);
    fly(1);
    expect(boot.light.share).toBe(0);
  });

  it("holds its test until the other pilot is there, and never goes back", () => {
    const { boot, combat, fly } = putOn();

    boot.start(false);
    combat.view = { phase: "waiting", seconds: 0 };
    fly(20);
    expect(boot.seconds).toBe(WAITS_AT_SECONDS);

    combat.view = { phase: "countdown", seconds: TEST_SECONDS };
    fly(0.5);
    expect(boot.seconds).toBe(WAITS_AT_SECONDS);

    combat.view = { phase: "countdown", seconds: 0 };
    fly(0.5);
    expect(boot.seconds).toBeGreaterThanOrEqual(TEST_SECONDS);
  });

  it("opens slower for BVR, and gently for who wears a headset", () => {
    const dogfight = secondsToOpen({});

    expect(secondsToOpen({ battle: "bvr" })).toBeGreaterThan(dogfight * 2);
    expect(secondsToOpen({ worn: {} })).toBeGreaterThan(dogfight * 1.5);
  });

  it("dazzles nobody who wears a headset", () => {
    const { boot, combat, fly } = putOn({ worn: {} });

    boot.start(false);
    combat.view = { phase: "live", seconds: 300 };
    fly(0.9);
    expect(boot.dazzle).toBe(1);
  });
});

describe("the start of the fight", () => {
  it("waits for the land, but not for ever, and is asked for once", () => {
    const { boot, combat, fly } = putOn();

    boot.start(false);
    fly(5, { isSeen: false, isLoading: false });
    fly(4, { isSeen: true, isLoading: true });
    expect(combat.beReady).not.toHaveBeenCalled();

    fly(5, { isSeen: true, isLoading: true });
    fly(5);
    expect(combat.beReady).toHaveBeenCalledOnce();
  });

  it("is told at once in a fight that goes on, whose sky stays", () => {
    const { boot, combat, fly } = putOn();

    fly(3);
    boot.start(true);
    fly(FRAME / 2);
    expect(combat.beReady).toHaveBeenCalledOnce();
    expect(boot.light.share).toBe(1);
  });
});

describe("a way out of what is seen", () => {
  it("is taken once it is dark, and by one press only", () => {
    const { boot, fly } = putOn();
    const change = vi.fn<() => void>();

    fly(3);
    boot.leave(change);
    boot.leave(change);
    fly(1);
    expect(boot.light.share).toBe(0);
    expect(change).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(change).toHaveBeenCalledOnce();
    fly(3);
    expect(boot.light.share).toBe(1);
  });

  it("is forgotten when a fight comes first", () => {
    const { boot } = putOn();
    const change = vi.fn<() => void>();

    boot.leave(change);
    boot.start(false);
    vi.runAllTimers();
    expect(change).not.toHaveBeenCalled();
  });

  it("stays dark when it leads off the page, until one comes back to it", () => {
    const { boot, fly } = putOn();
    const page = new EventTarget();
    vi.stubGlobal("addEventListener", page.addEventListener.bind(page));

    fly(3);
    boot.leave(() => {}, true);
    fly(1);
    vi.runAllTimers();
    fly(3);
    expect(boot.light.share).toBe(0);

    page.dispatchEvent(new Event("pageshow"));
    fly(3);
    expect(boot.light.share).toBe(1);
  });
});

describe("a picture with the lights out", () => {
  it("has its screens as bright as before", () => {
    const renderer = { toneMappingExposure: 1 };

    for (const share of [1, 0.5, 0]) {
      leaveLight(renderer, 0.9, share);
      expect(renderer.toneMappingExposure * screenGlow.value).toBeCloseTo(0.9);
    }
    expect(renderer.toneMappingExposure).toBeLessThan(0.001);
    leaveLight(renderer, 1, 1);
  });
});
