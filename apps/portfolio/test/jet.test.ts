import { describe, expect, it } from "vitest";
import {
  CONTROL_CHECK_SECONDS,
  checkControls,
  NEUTRAL,
} from "@/jet/checkSequence";
import { type Openings, STAND_IN, isPartSeen } from "@/jet/visibleParts";

const shut: Openings = {
  isInCockpit: false,
  isCanopyOpen: false,
  isBayOpen: false,
};

describe("the control check", () => {
  it("takes every control to its stops, one at a time, and ends neutral", () => {
    const controls = { ...NEUTRAL };
    const reached = new Map<string, number>();

    for (let time = 0; time < CONTROL_CHECK_SECONDS; time += 0.02) {
      checkControls(time, controls);

      const moving = Object.entries(controls).filter(
        ([, value]) => value !== 0,
      );

      expect(moving.length).toBeLessThanOrEqual(1);
      for (const [name, value] of moving) {
        reached.set(name, Math.max(reached.get(name) ?? 0, value));
      }
    }

    expect([...reached.keys()].toSorted()).toEqual([
      "airbrake",
      "pitch",
      "roll",
      "yaw",
    ]);
    for (const most of reached.values()) expect(most).toBeCloseTo(1, 2);
  });
});

describe("isPartSeen", () => {
  it("hides the insides until what is over them opens", () => {
    expect(isPartSeen("CKPT_Seat_C", shut)).toBe(false);
    expect(isPartSeen("CKPT_Seat_C", { ...shut, isCanopyOpen: true })).toBe(
      true,
    );
    expect(isPartSeen("BAY_Rail_C_01", shut)).toBe(false);
    expect(isPartSeen("BAY_Rail_C_01", { ...shut, isBayOpen: true })).toBe(
      true,
    );
  });

  it("shows a cockpit through the shut canopy, and the real one past it", () => {
    expect(isPartSeen(STAND_IN, shut)).toBe(true);
    expect(isPartSeen(STAND_IN, { ...shut, isCanopyOpen: true })).toBe(false);
    expect(isPartSeen(STAND_IN, { ...shut, isInCockpit: true })).toBe(false);
  });

  it("keeps the bay's doors, which are the belly when shut", () => {
    expect(isPartSeen("DOOR_BayInside_L", shut)).toBe(true);
  });

  it("never draws what is only there to be touched", () => {
    const cockpit = { ...shut, isInCockpit: true, isCanopyOpen: true };

    expect(isPartSeen("CKPT_Hit_Lever", cockpit)).toBe(false);
  });

  it("always draws the skin and the control surfaces from outside", () => {
    expect(isPartSeen("AIRFRAME_Skin_C", shut)).toBe(true);
    expect(isPartSeen("CS_Elevon_Inner_L", shut)).toBe(true);
    expect(isPartSeen("GEAR_Main_L_Strut", shut)).toBe(true);
  });
});
