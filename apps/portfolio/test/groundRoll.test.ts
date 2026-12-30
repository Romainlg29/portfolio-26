import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  findCourse,
  type GoingJet,
  toldSpeedOf,
} from "@/dogfight/hud/groundRoll";

const NOSE = new Vector3(0, 0, -1);
const WIND = new Vector3(3, 0, -4);

const going = (velocity: Vector3, isOnWheels = true): GoingJet => ({
  own: { velocity },
  shown: { own: { wind: WIND } },
  approach: { isOnWheels },
});
const courseOf = (jet: GoingJet): Vector3 =>
  findCourse(jet, NOSE, new Vector3()).normalize();

describe("what a jet on its wheels tells of how it goes", () => {
  it("says that it stands still, in any wind", () => {
    expect(toldSpeedOf(going(new Vector3()))).toBe(0);
  });

  it("points ahead while it stands, whatever is left of its speed", () => {
    for (const rest of [
      new Vector3(0.04, 0, 0),
      new Vector3(-0.03, 0.02, 0.03),
    ]) {
      expect(courseOf(going(rest)).angleTo(NOSE)).toBeLessThan(0.003);
    }
  });

  it("does not jump as its wheels leave the ground", () => {
    const fast = new Vector3(4, 2, -75);

    expect(toldSpeedOf(going(fast))).toBe(toldSpeedOf(going(fast, false)));
    expect(courseOf(going(fast)).angleTo(fast)).toBeLessThan(1e-6);
  });

  it("goes by the air in flight, however slow it is", () => {
    const falling = new Vector3(0, -5, 0);

    expect(toldSpeedOf(going(falling, false))).toBeCloseTo(Math.sqrt(50));
    expect(courseOf(going(falling, false)).y).toBe(-1);
  });
});
