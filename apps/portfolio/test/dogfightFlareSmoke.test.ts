import { Countermeasures } from "@aeronautic/countermeasures";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { createFlight } from "@/dogfight/scene/airspeed";
import { FlareSmoke } from "@/dogfight/scene/FlareSmoke";

const FRAME = 1 / 60;
const LIT = { intensityCandelas: 1e5, trailCandelas: 0, radiusMeters: 0.2 };

const createSalvo = (count = 2) => {
  const flares = new Countermeasures();
  const smoke = new FlareSmoke({ missiles: 4, puffs: 64 }, createFlight());
  const own = new ShownJet();
  const foe = new ShownJet();
  const theatre = {
    shown: { own, foe, missiles: new Map() },
    passedSeconds: FRAME,
    pace: 1,
  };
  const { trails } = smoke.mesh.userData.missileSmoke as {
    trails: {
      burning: boolean;
      nozzle: { position: Vector3 };
      settings: { propellantKilograms?: number };
    }[];
  };

  foe.position.set(100, 3000, -50);
  smoke.follow(flares, "foe", theatre);

  for (let index = 0; index < count; index += 1) {
    flares._burning.push({
      position: new Vector3(0, -index, 5),
      velocity: new Vector3(0, -30, -200),
      ageSeconds: 0.2,
      grain: {} as never,
      light: { ...LIT },
      smoke: {} as never,
    });
  }

  const follow = () => smoke.follow(flares, "foe", theatre);

  return { flares, smoke, own, trails, follow };
};

describe("the smoke of flares", () => {
  it("is of each that burns, where it is in the air", () => {
    const { flares, smoke, trails, follow } = createSalvo();

    follow();

    expect(trails).toHaveLength(2);
    expect(smoke.mesh.visible).toBe(true);
    // Ahead of the last frame by what it flew since
    expect(trails[1]!.nozzle.position.toArray()).toEqual([
      100,
      expect.closeTo(2999 - 30 * FRAME),
      expect.closeTo(-45 - 200 * FRAME),
    ]);
    // The ribbon that it stands for is not drawn too
    expect(flares.smoke.visible).toBe(false);
  });

  it("begins when a flare lights, not when it is let go", () => {
    const { flares, trails, follow } = createSalvo(1);

    flares._burning[0]!.light.radiusMeters = 0;
    follow();
    expect(trails).toHaveLength(0);

    flares._burning[0]!.light.radiusMeters = 0.2;
    follow();
    expect(trails).toHaveLength(1);
  });

  it("stays in the air when a flare is out", () => {
    const { flares, trails, follow } = createSalvo();

    follow();
    flares._burning.shift();
    follow();

    expect(trails.map(({ burning }) => burning)).toEqual([false, true]);
  });

  it("dwindles as a flare burns out", () => {
    const { flares, trails, follow } = createSalvo(1);
    const [flare] = flares._burning;
    const smoked = [0.2, 0.75, 0.85, 0.95].map((share) => {
      flare!.ageSeconds = share * flares.burnTimeSeconds;
      follow();

      return trails[0]!.settings.propellantKilograms!;
    });

    expect(smoked[0]).toBe(flares.flare.massKilograms);
    expect(smoked).toEqual(smoked.toSorted((one, other) => other - one));
    expect(new Set(smoked).size).toBe(smoked.length);
  });

  it("stays behind as the visitor flies on", () => {
    const { smoke, own, follow } = createSalvo();

    own.position.set(0, 3000, -500);
    follow();

    expect(smoke.position.toArray()).toEqual([-0, -3000, 500]);
  });

  it("is gone where another moment is shown", () => {
    const { flares, smoke, trails, follow } = createSalvo();

    follow();
    flares.clear();
    smoke.clearSmoke();
    follow();

    expect(trails).toHaveLength(0);
    expect(smoke.mesh.visible).toBe(false);
  });
});
