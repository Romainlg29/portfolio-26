import { readFileSync } from "node:fs";
import { Euler, Quaternion } from "three";
import { describe, expect, it } from "vitest";
import { readAirfields } from "@/dogfight/airfields/airfields";
import { Landing, landingWords } from "@/dogfight/airfields/Landing";
import { NO_DAMAGE, WHOLE } from "@/dogfight/combat/parts";
import { OwnJet, STEP_SECONDS } from "@/dogfight/flight/OwnJet";
import { Rules } from "@/dogfight/flight/Rules";
import { systems } from "@/dogfight/net/conditionMessages";
import type { View } from "@/dogfight/net/messages";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const GEAR_DOWN = 1 << 11;
const NOSE_UP = 0.15;

/** Comes down on a runway with idle engines and an untouched stick. */
const land = (sinks: number, gear = 1) => {
  const rules = new Rules(new WebAssembly.Instance(module));
  const [from, to] = readAirfields(rules)[0]!.ends;
  const length = Math.hypot(to.east - from.east, to.south - from.south);
  const east = (to.east - from.east) / length;
  const south = (to.south - from.south) / length;
  const own = new OwnJet(rules);
  const landing = new Landing((x, z) => rules.groundHeight(x, z));
  const x = from.east + east * 400;
  const z = from.south + south * 400;
  const you = {
    position: [x, rules.groundHeight(x, z) + (gear > 0 ? 3.2 : 1.7), z],
    velocity: [east * 72, -sinks, south * 72],
    attitude: new Quaternion()
      .setFromEuler(new Euler(NOSE_UP, Math.atan2(-east, -south), 0, "YXZ"))
      .toArray(),
    rates: [0, 0, 0],
    throttle: 0,
    loadFactor: 1,
    angleOfAttackRadians: 0.2,
    surfaces: [0, 0, 0, 0],
    fuelKilograms: 2000,
    stamina: 1,
    airframe: [...WHOLE],
    damage: NO_DAMAGE,
    acknowledged: 0,
    // As a server says it that knows of no wheels yet
    systems: systems.parse({ engines: [1, 1], auxiliary: 0, gear, ice: 0 }),
  } as unknown as View["you"];

  rules.hang({ assignment: {}, arePylonsFitted: false });
  own.correct({ phase: "live", you, step: 0, sky: "day", windSeed: null });
  own.show(1, 0);
  landing.follow(own, 0);
  for (let step = 0; step < 60 * 9; step += 1) {
    own.step({
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 0,
      airbrake: 0,
      isFiring: false,
      isLimiterOff: false,
      switches: gear > 0 ? GEAR_DOWN : 0,
    });
    own.show(1, STEP_SECONDS);
    landing.follow(own, STEP_SECONDS);
  }

  return { own, landing };
};

describe("a landing by the page's own rules", () => {
  it("is soft on whole wheels", () => {
    const { own, landing } = land(0.8);

    expect(own.systems.legs).toEqual([1, 1, 1]);
    expect(own.systems.tyres).toEqual([1, 1, 1]);
    expect(landingWords(landing)).toMatch(/SMOOTH|GOOD/);
    expect(landing.rolls).toBeGreaterThan(0.3);
  });

  it("bounces when it is hard", () => {
    const { own, landing } = land(3.5);

    expect(landing.bounces).toBeGreaterThan(0);
    expect(own.systems.legs).toEqual([1, 1, 1]);
  });

  it("ends on the belly when it is far too hard", () => {
    const { own, landing } = land(8);

    expect(own.systems.legs).toEqual([0, 0, 0]);
    expect(landing.isBroken).toBe(true);
    expect(landing.grinds).toBeGreaterThan(0);
  });

  it("slides without its gear, which stays as whole as it was", () => {
    const { own, landing } = land(1, 0);

    expect(own.systems.legs).toEqual([1, 1, 1]);
    expect(landing.grinds).toBeGreaterThan(0);
    expect(landing.rolls).toBe(0);
  });
});
