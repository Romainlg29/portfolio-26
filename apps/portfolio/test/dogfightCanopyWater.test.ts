import { describe, expect, it } from "vitest";
import { CanopyWater } from "@/dogfight/glass/CanopyWater";

const FRAME = 1 / 60;
const SPEED = 230;

const fly = (water: CanopyWater, seconds: number, taken: number): void => {
  for (let passed = 0; passed < seconds; passed += FRAME) {
    water.advance(taken, SPEED, FRAME);
  }
};

describe("the water on the canopy", () => {
  it("gathers in a cloud", () => {
    const water = new CanopyWater(false);

    fly(water, 0.5, 0.9);
    expect(water.wetness).toBeGreaterThan(0.2);
    fly(water, 3, 0.9);
    expect(water.wetness).toBe(1);
  });

  it("gathers more slowly in a thin one", () => {
    const thin = new CanopyWater(false);
    const thick = new CanopyWater(false);

    fly(thin, 1, 0.1);
    fly(thick, 1, 0.9);
    expect(thin.wetness).toBeGreaterThan(0);
    expect(thin.wetness).toBeLessThan(thick.wetness);
  });

  it("dries within some seconds", () => {
    const water = new CanopyWater(false);

    fly(water, 3, 1);
    fly(water, 2, 0);
    expect(water.wetness).toBeGreaterThan(0.3);
    fly(water, 6, 0);
    expect(water.wetness).toBe(0);
  });

  it("creeps aft while it is wet", () => {
    const water = new CanopyWater(false);

    fly(water, 1, 1);

    const { flowMeters } = water;

    fly(water, 1, 1);
    expect(water.flowMeters).toBeGreaterThan(flowMeters);
    fly(water, 10, 0);
    expect(water.flowMeters).toBe(0);
  });

  it("stays where it is for who asked for less motion", () => {
    const water = new CanopyWater(true);

    fly(water, 3, 1);
    expect(water.wetness).toBe(1);
    expect(water.flowMeters).toBe(0);
  });
});
