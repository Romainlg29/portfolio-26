import { describe, expect, it } from "vitest";
import { NO_DAMAGE } from "@/dogfight/combat/parts";
import { isMeantTap } from "@/dogfight/input/meantTap";
import { FULL_THROTTLE } from "@/dogfight/input/PilotInput";
import {
  DRY_SHARE,
  shareOfThrottle,
  slideThrottle,
  STOP_PIXELS,
} from "@/dogfight/input/throttleTrack";
import { readTouchKeys } from "@/dogfight/menu/readTouchKeys";
import { nearestKey } from "@/dogfight/menu/nearestKey";

describe("a thumb that comes down between the keys", () => {
  const keys = [
    { x: 0, y: 0, reach: 40 },
    { x: 100, y: 0, reach: 20 },
  ];

  it("is the key's whose edge is nearest, and not whose middle is", () => {
    expect(nearestKey({ x: 55, y: 0 }, keys, 18)).toBe(0);
    expect(nearestKey({ x: 72, y: 0 }, keys, 18)).toBe(1);
  });

  it("is nobody's far from all of them", () => {
    expect(nearestKey({ x: 0, y: 90 }, keys, 18)).toBe(-1);
    expect(nearestKey({ x: 0, y: 0 }, [], 18)).toBe(-1);
  });
});

describe("a tap of the thumb that steers", () => {
  it("is meant for the cockpit when it is short and by itself", () => {
    expect(isMeantTap({ downAt: 5000, upAt: 5120, steeredAt: null })).toBe(
      true,
    );
    expect(isMeantTap({ downAt: 5000, upAt: 5400, steeredAt: null })).toBe(
      false,
    );
    expect(isMeantTap({ downAt: 5000, upAt: 5120, steeredAt: 4800 })).toBe(
      false,
    );
  });
});

describe("the throttle's lever", () => {
  it("never leaves its way, whatever the throttle is", () => {
    expect(shareOfThrottle(1.1)).toBeCloseTo(1);
    expect(shareOfThrottle(1.2)).toBe(1);
    expect(shareOfThrottle(-0.1)).toBe(0);
  });

  const lengthPixels = 200;
  /** Where the thumb puts it that came down with the lever at `from` */
  const after = (from: number, upPixels: number): number =>
    shareOfThrottle(slideThrottle({ from, upPixels, lengthPixels }));

  it("goes from where it is, and not to where the thumb came down", () => {
    expect(slideThrottle({ from: 0.5, upPixels: 0, lengthPixels })).toBe(0.5);
    expect(after(0.5, 20)).toBeCloseTo(shareOfThrottle(0.5) + 0.1);
  });

  it("stops at full dry power before the reheat, and at both ends", () => {
    const toStop = (DRY_SHARE - shareOfThrottle(0.5)) * lengthPixels;

    expect(after(0.5, toStop + STOP_PIXELS / 2)).toBeCloseTo(DRY_SHARE);
    expect(after(0.5, toStop + STOP_PIXELS * 2)).toBeGreaterThan(DRY_SHARE);
    expect(after(0.5, 999)).toBeCloseTo(1);
    expect(after(0.5, -999)).toBe(0);
    expect(after(FULL_THROTTLE, -0.22 * lengthPixels - 4)).toBeCloseTo(
      DRY_SHARE,
    );
  });
});

describe("what the keys show", () => {
  const read = (you: object, others: object = {}) =>
    readTouchKeys({
      view: {
        isFireHeld: false,
        holdSeconds: null,
        sensors: { radar: { mode: "search" } },
        you: {
          stores: { left: "aam_short_range", right: "aam_long_range" },
          weapon: "aam_short_range",
          rounds: 180,
          decoys: 48,
          chaff: 0,
          damage: NO_DAMAGE,
          lock: 1,
          lockOn: null,
          launchRefusal: null,
          ...you,
        },
      },
      isSafe: false,
      isOnFoe: false,
      isLimiterOff: false,
      throttle: 0.9,
      ...others,
    } as unknown as Parameters<typeof readTouchKeys>[0]);

  it("lights the missile only when it can go", () => {
    expect(read({})).toMatchObject({ missile: "ready", missiles: 1 });
    expect(read({ lock: 0.44 })).toMatchObject({
      missile: "waiting",
      lockProgress: 0.4,
    });
    expect(read({ launchRefusal: "tooFar" }).missile).toBe("waiting");
    expect(read({}, { isSafe: true })).toMatchObject({
      missile: "waiting",
      gun: "waiting",
    });
  });

  it("counts what is left on the wings' racks", () => {
    const leftOf = (load: string) => read({ stores: { wing: load } }).missiles;

    expect(leftOf("aam_short_range_3")).toBe(3);
    expect(leftOf("aam_short_range_3:0")).toBe(0);
  });

  it("has the key for a fire only while an engine burns", () => {
    const burning = (...fires: number[]) =>
      read({ damage: { ...NO_DAMAGE, fires } }).isEngineBurning;

    expect(burning(0, 0, 0)).toBe(false);
    expect(burning(0, 0.6, 0)).toBe(true);
    // The body's tanks have no such handle
    expect(burning(0, 0, 1)).toBe(false);
  });

  it("says what has run out before all else", () => {
    expect(read({ stores: {}, rounds: 0 }, { isSafe: true })).toMatchObject({
      missile: "empty",
      gun: "empty",
      chaff: 0,
    });
  });
});
