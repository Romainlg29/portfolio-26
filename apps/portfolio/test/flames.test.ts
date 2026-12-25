import { describe, expect, it } from "vitest";
import { plumeThrottle } from "@/jet/engine/nozzleExits";

describe("the throttle a plume is given", () => {
  it("is the engine's own without reheat, and with all of it", () => {
    expect(plumeThrottle(0)).toBe(0);
    expect(plumeThrottle(1)).toBe(1);
    expect(plumeThrottle(1.1)).toBeCloseTo(1.1, 6);
  });

  it("lights the flame as soon as the reheat lights the steel", () => {
    // Its library shows a whole first flame from 1.03 on
    expect(plumeThrottle(1.0001)).toBeGreaterThanOrEqual(1.03);
  });

  it("only grows with the engine's", () => {
    let last = plumeThrottle(1);

    for (let throttle = 1.005; throttle <= 1.1; throttle += 0.005) {
      const next = plumeThrottle(throttle);

      expect(next).toBeGreaterThan(last);
      last = next;
    }
  });
});
