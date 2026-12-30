import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Tears } from "@/dogfight/combat/Tears";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { type AirOf, type FeltAir, Rules } from "@/dogfight/flight/Rules";
import type { Combat } from "@/dogfight/combat/Combat";
import { rumbleOf } from "@/dogfight/sound/rumbleOf";
import { createQuietLanding } from "./noAirfields";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const OVER_THE_SEA = new Vector3(-40_000, 5500, 0);

const feel = (air: AirOf, place = OVER_THE_SEA): FeltAir => {
  const felt = { wind: new Vector3(), gusts: 0 };

  new Rules(new WebAssembly.Instance(module)).feelAir(felt, air, place);

  return felt;
};

describe("the wind", () => {
  it("is the same for whoever is told the same number", () => {
    const air = { windSeed: 7, sky: "day" } as const;

    expect(feel(air)).toEqual(feel(air));
    expect(feel(air).wind.length()).toBeGreaterThan(2);
    expect(feel(air).wind).not.toEqual(feel({ ...air, windSeed: 8 }).wind);
  });

  it("has far stronger gusts in a storm", () => {
    const fair = feel({ windSeed: 7, sky: "day" });
    const storm = feel({ windSeed: 7, sky: "storm" });

    expect(storm.gusts).toBeGreaterThan(fair.gusts * 3);
  });

  it("does not blow for a server or a flight from before there was any", () => {
    const { wind, gusts } = feel({ windSeed: null, sky: "storm" });

    expect(wind.length()).toBe(0);
    expect(gusts).toBe(0);
  });
});

describe("the rumble of the air", () => {
  const rumble = (angleOfAttackRadians: number, gusts: number): number => {
    const own = Object.assign(new ShownJet(), { gusts });
    const combat = {
      own: { angleOfAttackRadians, loadFactor: 1 },
      shown: { own },
      tears: new Tears(),
      landing: createQuietLanding(),
      view: { phase: "live", you: { overspeeds: [] } },
    } as unknown as Combat;

    return rumbleOf(combat, 0.5);
  };

  it("is heard near the stall and in a storm, and hardly else", () => {
    const quiet = rumble(0.1, 0.4);

    expect(quiet).toBeLessThan(0.01);
    expect(rumble(0.4, 0.4)).toBeGreaterThan(0.2);
    expect(rumble(0.1, 4.8)).toBeGreaterThan(0.1);
  });
});
