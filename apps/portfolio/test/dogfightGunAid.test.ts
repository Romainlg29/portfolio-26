import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Combat } from "@/dogfight/combat/Combat";
import { GunAid } from "@/dogfight/combat/GunAid";
import { gunLead } from "@/dogfight/combat/gunLead";
import type { Controls } from "@/dogfight/flight/Rules";

const STILL = new Vector3();
const AHEAD = 600;

/** A jet so far off ahead of the visitor's, which flies along with it. */
const behind = (aside: number, rounds = 100): Combat =>
  ({
    view: {
      phase: "live",
      isFireHeld: false,
      you: { rounds },
      sensors: {
        targetId: 1,
        tracks: [{ id: 1, rangeMeters: AHEAD, ageSeconds: 0 }],
      },
    },
    own: {
      isPilotOut: false,
      position: new Vector3(),
      velocity: new Vector3(0, 0, -250),
      attitude: new Quaternion(),
    },
    others: {
      seen: new Map([
        [
          1,
          {
            position: new Vector3(aside, 0, -AHEAD),
            velocity: new Vector3(0, 0, -250),
            acceleration: STILL,
          },
        ],
      ]),
    },
  }) as unknown as Combat;

const holding = (isFiring = true): Controls => ({
  pitch: 0,
  roll: 0,
  yaw: 0,
  throttle: 1,
  airbrake: 0,
  isFiring,
  isLimiterOff: false,
  switches: 0,
});

const steer = (combat: Combat, controls = holding()): Controls => {
  new GunAid().steer(combat, controls, 1 / 60);

  return controls;
};

describe("the lead of the gun", () => {
  it("is farther on for a jet that turns, and higher for the drop", () => {
    const towards = new Vector3(0, 0, -AHEAD);
    const drift = new Vector3(100, 0, 0);
    const straight = gunLead(new Vector3(), {
      towards,
      drift,
      acceleration: STILL,
    });
    const turning = gunLead(new Vector3(), {
      towards,
      drift,
      acceleration: new Vector3(50, 0, 0),
    });

    expect(straight.x).toBeGreaterThan(55);
    expect(turning.x - straight.x).toBeGreaterThan(7);
    expect(straight.y).toBeGreaterThan(1);
  });
});

describe("the aiming help", () => {
  it("steers to a mark near the nose, and keeps the rounds until on it", () => {
    const controls = steer(behind(30));

    expect(controls.yaw).toBeGreaterThan(0);
    expect(controls.roll).toBeGreaterThan(0);
    expect(controls.isFiring).toBe(false);
  });

  it("lets go of them once the nose is on the mark", () => {
    expect(steer(behind(0)).isFiring).toBe(true);
  });

  it.each([
    ["with the trigger let go", behind(30), holding(false)],
    ["with the mark far off the nose", behind(400), holding()],
    ["without a round", behind(30, 0), holding()],
  ])("leaves the stick alone %s", (_case, combat, controls) => {
    const before = { ...controls };

    expect(steer(combat, controls)).toEqual(before);
  });
});
