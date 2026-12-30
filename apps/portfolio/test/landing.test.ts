import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { brokenIn, hasBurst, hasLostLeg } from "@/dogfight/airfields/broken";
import {
  Landing,
  landingWords,
  type Thump,
} from "@/dogfight/airfields/Landing";
import { feelOfThump } from "@/dogfight/haptics/feelOf";
import { heardOfThump } from "@/dogfight/sound/heardOf";

const FRAME = 1 / 60;
/** As high as the wheels just miss the ground, and as they stand. */
const OVER_METERS = 2.7;
const STANDS_METERS = 2.42;
const ON_BELLY_METERS = 0.8;

type Wheels = [nose: number, left: number, right: number];

/** A jet over flat ground, and what is heard of it. */
const createJet = () => {
  const landing = new Landing(() => 0);
  const thumps: Thump[] = [];
  const jet = {
    position: new Vector3(0, OVER_METERS, 0),
    attitude: new Quaternion(),
    velocity: new Vector3(0, 0, -70),
    rates: new Vector3(),
    systems: {
      engines: [1, 1] as [number, number],
      auxiliary: 0,
      gear: 1,
      ice: 0,
      bay: 0,
      gearWholeness: 1,
      bayWholeness: 1,
      legs: [1, 1, 1] as Wheels,
      tyres: [1, 1, 1] as Wheels,
    },
  };

  landing.onThump((thump) => thumps.push(thump));

  /** Is there for a while, on its way down so fast. */
  const stay = (meters: number, sinks: number, seconds = FRAME): void => {
    jet.position.y = meters;
    jet.velocity.y = -sinks;
    for (let left = seconds; left > 0; left -= FRAME) {
      landing.follow(jet, FRAME);
    }
  };

  landing.follow(jet, 0);

  return { jet, landing, thumps, stay };
};

describe("how the jet comes down", () => {
  it("is told by its sink just before the wheels touch", () => {
    const { landing, thumps, stay } = createJet();

    stay(OVER_METERS, 1.5, 0.5);
    expect(thumps).toEqual([]);
    stay(STANDS_METERS, 0.2);

    expect(thumps.map(({ kind }) => kind)).toEqual(["wheel", "wheel", "wheel"]);
    expect(landing.sinks).toBeCloseTo(1.5);
    expect(landing.rolls).toBe(1);
    expect(landing.grinds).toBe(0);
    expect(landingWords(landing)).toBe("TOUCHDOWN 300 FT/MIN  GOOD");
  });

  it("counts each bounce, and keeps the hardest blow", () => {
    const { landing, stay } = createJet();

    stay(OVER_METERS, 3, 0.5);
    stay(STANDS_METERS, 0);
    stay(OVER_METERS + 1, -1, 1);
    stay(OVER_METERS, 2, 0.5);
    stay(STANDS_METERS, 0);

    expect(landing.bounces).toBe(1);
    expect(landingWords(landing)).toBe("TOUCHDOWN 590 FT/MIN  FIRM  BOUNCED 1");
  });

  it("begins anew after a round in the air", () => {
    const { landing, stay } = createJet();

    stay(OVER_METERS, 4, 0.5);
    stay(STANDS_METERS, 0);
    stay(OVER_METERS + 300, 0, 20);
    stay(OVER_METERS, 0.6, 0.5);
    stay(STANDS_METERS, 0);

    expect(landing.bounces).toBe(0);
    expect(landing.sinks).toBeCloseTo(0.6);
  });

  it("is not felt where the jet is put on the ground at once", () => {
    const { jet, landing, thumps, stay } = createJet();

    jet.position.y = STANDS_METERS;
    landing.follow(jet, 0);
    stay(STANDS_METERS, 0, 1);

    expect(thumps).toEqual([]);
    expect(landing.sinceSeconds).toBe(Infinity);
  });
});

describe("what breaks on the ground", () => {
  it("is heard and felt on its own side", () => {
    const { jet, landing, thumps, stay } = createJet();

    stay(OVER_METERS, 6, 0.5);
    stay(STANDS_METERS, 5);
    thumps.length = 0;
    jet.systems.tyres[1] = 0;
    stay(STANDS_METERS, 1);
    jet.systems.legs[2] = 0;
    jet.systems.tyres[2] = 0;
    stay(STANDS_METERS, 1);

    expect(thumps.map(({ kind, aside }) => [kind, Math.sign(aside)])).toEqual([
      ["burst", -1],
      ["leg", 1],
    ]);
    expect(landingWords(landing)).toContain("TOO HARD");
    expect(thumps.map((thump) => feelOfThump(thump))).toEqual([
      "struck",
      "struck",
    ]);
    expect(thumps.map((thump) => heardOfThump(thump).share)).toEqual([1, 1]);
  });

  it("grinds on the belly of a jet without its gear", () => {
    const { jet, landing, thumps, stay } = createJet();

    jet.systems.gear = 0;
    stay(OVER_METERS, 1, 0.5);
    stay(ON_BELLY_METERS, 0);

    expect(thumps.every(({ kind }) => kind === "skin")).toBe(true);
    expect(landing.grinds).toBe(1);
    expect(landing.rolls).toBe(0);
  });

  it("is the same in bits for others as it is for oneself", () => {
    const bits = brokenIn({ legs: [1, 0, 0.4], tyres: [0, 0, 1] });

    expect(brokenIn({ broken: bits })).toBe(bits);
    expect([0, 1, 2].map((index) => hasLostLeg(bits, index))).toEqual([
      false,
      true,
      false,
    ]);
    expect([0, 1, 2].map((index) => hasBurst(bits, index))).toEqual([
      true,
      true,
      false,
    ]);
  });
});

it("says no more of a soft landing than of a firm one in the hand", () => {
  expect(feelOfThump({ kind: "wheel", sinks: 1, aside: 0 })).toBe("touchdown");
  expect(feelOfThump({ kind: "wheel", sinks: 4, aside: 0 })).toBe("struck");
});
