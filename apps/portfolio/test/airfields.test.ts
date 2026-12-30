import { readFileSync } from "node:fs";
import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type Airfield, readAirfields } from "@/dogfight/airfields/airfields";
import { Approach } from "@/dogfight/airfields/Approach";
import { WHEELS } from "@/dogfight/airfields/wheels";
import { Rules } from "@/dogfight/flight/Rules";
import { approachRows, lacksCrew } from "@/dogfight/hud/paintApproach";
import type { View } from "@/dogfight/net/messages";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const rules = new Rules(new WebAssembly.Instance(module));
const airfields = readAirfields(rules);
const ajaccio = airfields.find(({ name }) => name === "Ajaccio")!;
const UP = new Vector3(0, 1, 0);

/** Lined up with the first end of a runway: so far before it, so high over it. */
const jetBefore = (
  { ends: [from, to] }: Airfield,
  {
    before,
    over,
    gear = 0,
    sinks = 3,
    speed = 75,
  }: Record<string, number> & {
    before: number;
    over: number;
  },
) => {
  const ahead = new Vector3(to.east - from.east, 0, to.south - from.south);

  ahead.normalize();

  return {
    position: new Vector3(
      from.east,
      from.heightMeters + over,
      from.south,
    ).addScaledVector(ahead, -before),
    velocity: ahead.clone().multiplyScalar(speed).setY(-sinks),
    attitude: new Quaternion().setFromAxisAngle(
      UP,
      Math.atan2(-ahead.x, -ahead.z),
    ),
    systems: { gear },
  } as unknown as Parameters<Approach["follow"]>[0];
};

const approachOf = (terms: Parameters<typeof jetBefore>[1]): Approach => {
  const approach = new Approach(airfields, (x, z) => rules.groundHeight(x, z));

  approach.follow(jetBefore(ajaccio, terms));

  return approach;
};

/** As high as the wheels hold a jet that stands. */
const STANDS_METERS = -WHEELS[1].foot.y;

describe("the island's airfields", () => {
  it("are the five that are there, each on ground as even as its runway", () => {
    expect(airfields.map(({ name }) => name).toSorted()).toEqual([
      "Ajaccio",
      "Bastia",
      "Calvi",
      "Figari",
      "Solenzara",
    ]);
    for (const { name, ends } of airfields) {
      const [from, to] = ends;

      for (const share of [0.02, 0.25, 0.5, 0.75, 0.98]) {
        const between = (one: number, other: number) =>
          one + (other - one) * share;
        const height = rules.groundHeight(
          between(from.east, to.east),
          between(from.south, to.south),
        );

        expect(
          Math.abs(height - between(from.heightMeters, to.heightMeters)),
          `${name} at ${share}`,
        ).toBeLessThan(0.1);
      }
    }
  });
});

describe("the way to an airfield", () => {
  it("leads to the end that is nearer, and down to where the wheels touch", () => {
    const approach = approachOf({ before: 8000, over: 435, gear: 1 });

    expect(approach.airfield?.name).toBe("Ajaccio");
    expect(approach.end?.runway).toBe("02");
    expect(approach.meters).toBeCloseTo(8300, -1);
    expect(approach.glideDegrees).toBeCloseTo(3, 1);
  });

  it("is one of landing only with the gear out", () => {
    const close = { before: 1000, over: 60 };

    expect(approachOf({ ...close, gear: 1 }).isLanding).toBe(true);
    expect(approachOf(close).isLanding).toBe(false);
    expect(approachOf(close).isGearForgotten).toBe(true);
    expect(approachOf({ ...close, gear: 1 }).isGearForgotten).toBe(false);
    // Low and slow, but a long way from any runway
    expect(approachOf({ before: 9000, over: 60 }).isGearForgotten).toBe(false);
  });

  it("warns of a sink that the legs would not bear, only near the ground", () => {
    const falling = { before: 500, gear: 1, sinks: 9 };

    expect(approachOf({ ...falling, over: 30 }).isSinkingTooFast).toBe(true);
    expect(approachOf({ ...falling, over: 400 }).isSinkingTooFast).toBe(false);
    expect(
      approachOf({ ...falling, over: 30, sinks: 3 }).isSinkingTooFast,
    ).toBe(false);
  });

  it("ends on the wheels, and not on legs that are folded", () => {
    const standing = { before: -400, over: STANDS_METERS, sinks: 0, speed: 0 };

    expect(approachOf({ ...standing, gear: 1 }).isOnGround).toBe(true);
    expect(approachOf({ ...standing, gear: 0.5 }).isOnGround).toBe(false);
    expect(
      approachOf({ ...standing, over: STANDS_METERS + 1, gear: 1 }).isOnGround,
    ).toBe(false);
  });
});

describe("what the helmet says of an airfield", () => {
  const rowsOf = (
    terms: Parameters<typeof jetBefore>[1],
    serviceSeconds: number | null = null,
  ) =>
    approachRows(
      approachOf(terms),
      { speed: terms.speed ?? 75, gear: terms.gear ?? 0 },
      serviceSeconds,
    );
  const standing = { before: -400, over: STANDS_METERS, sinks: 0, gear: 1 };

  it("is where it lies, and how steep the way down is once the gear is out", () => {
    expect(rowsOf({ before: 8000, over: 435 })).toEqual([
      "AJACCIO 02  4.5 NM  025",
    ]);
    expect(rowsOf({ before: 8000, over: 435, gear: 1 })[1]).toBe(
      "GEAR DOWN  GLIDE 3.0",
    );
  });

  it("goes from stopping, by the crew's work, to leaving", () => {
    expect(rowsOf({ ...standing, speed: 40 })[1]).toBe(
      "STOP TO REARM AND REPAIR",
    );
    expect(rowsOf({ ...standing, speed: 0 })[1]).toBe("THROTTLE IDLE TO REARM");
    expect(rowsOf({ ...standing, speed: 0 }, 7.2)[1]).toBe(
      "REARM AND REPAIR 8 S",
    );
    expect(rowsOf({ ...standing, speed: 0 }, 0)[1]).toBe("READY FOR TAKE-OFF");
  });

  it("is said unasked to a jet that lacks what a crew has", () => {
    const you = {
      stores: {},
      fuelKilograms: 4000,
      health: 100,
      rounds: 100,
    } as View["you"];

    expect(lacksCrew({ you }, true)).toBe(false);
    expect(lacksCrew({ you: { ...you, fuelKilograms: 500 } }, true)).toBe(true);
    expect(lacksCrew({ you: { ...you, health: 20 } }, true)).toBe(true);
    expect(lacksCrew({ you: { ...you, rounds: 0 } }, false)).toBe(true);
  });
});
