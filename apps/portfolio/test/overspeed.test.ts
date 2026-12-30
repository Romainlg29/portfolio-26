import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Combat } from "../src/dogfight/combat/Combat";
import { NO_DAMAGE } from "../src/dogfight/combat/parts";
import { cautionsAboard } from "../src/dogfight/hud/cautions";
import { readWarning } from "../src/dogfight/hud/readSituation";
import type { View } from "../src/dogfight/net/messages";
import { rumbleOf } from "../src/dogfight/sound/rumbleOf";
import { createEmptyApproach, createQuietLanding } from "./noAirfields";

type Overspeeds = View["you"]["overspeeds"];

const WHOLE = [1, 1, 1, 1, 1] as const;

const flying = (
  overspeeds: Overspeeds,
  altitudeMeters = 5000,
  missileWarnings: readonly unknown[] = [],
): Combat =>
  ({
    landing: createQuietLanding(),
    own: {
      position: new Vector3(0, altitudeMeters, 0),
      velocity: new Vector3(0, -100, -400),
      angleOfAttackRadians: 0,
      loadFactor: 1,
    },
    shown: {
      own: { health: 100, airframe: WHOLE, damage: NO_DAMAGE, gusts: 0 },
    },
    missiles: new Map(),
    approach: createEmptyApproach(),
    view: {
      phase: "live",
      sensors: { missileWarnings },
      you: {
        airframe: WHOLE,
        damage: NO_DAMAGE,
        fuelKilograms: 3000,
        isTracked: true,
        secondsOutside: 0,
        overspeeds,
      },
    },
  }) as unknown as Combat;

describe("a jet that goes too fast", () => {
  it("is told of its wings before its gear and its bay", () => {
    expect(readWarning(flying(["bay"]))?.words).toBe("BAY OVERSPEED");
    expect(readWarning(flying(["bay", "gear"]))?.words).toBe("GEAR OVERSPEED");
    expect(readWarning(flying(["airframe", "bay", "gear"]))).toEqual({
      words: "OVERSPEED",
      isUrgent: true,
    });
    expect(readWarning(flying([]))?.words).toBe("TRACKED");
  });

  it("is told first of what kills sooner", () => {
    const coming = [{ id: 1, direction: [0, 0, -1] }];

    expect(readWarning(flying(["airframe"], 400))?.words).toBe("PULL UP");
    expect(readWarning(flying(["airframe"], 5000, coming))?.words).toBe(
      "MISSILE",
    );
  });

  it("has a light on the caution panel for as long as it lasts", () => {
    const lights = (overspeeds: Overspeeds) =>
      cautionsAboard(flying(overspeeds).view!).map(({ word }) => word);

    expect(lights(["gear"])).toEqual(["OVERSPEED"]);
    expect(lights([])).toEqual([]);
  });

  it("is shaken by the air only where the wings are too fast", () => {
    expect(rumbleOf(flying(["airframe"]), 1)).toBeGreaterThan(0);
    expect(rumbleOf(flying(["gear"]), 1)).toBe(0);
  });
});
