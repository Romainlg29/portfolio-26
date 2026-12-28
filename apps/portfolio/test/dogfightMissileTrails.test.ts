import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ShownJet, type ShownMissile } from "@/dogfight/combat/ShownFight";
import { createFlight } from "@/dogfight/scene/airspeed";
import { MissileTrails } from "@/dogfight/scene/MissileTrails";
import { motorOf } from "@/dogfight/scene/motorBurn";

const FRAME = 1 / 60;

const burntIn = (
  kind: ShownMissile["kind"],
  from: number,
  seconds: number,
): number => {
  const { propellantKilograms, burnSeconds } = motorOf(kind, from);

  return (propellantKilograms! / burnSeconds!) * seconds;
};

describe("what a missile's motor burns", () => {
  it("is all that it holds, over its burn", () => {
    expect(burntIn("aam_short_range", 0, 2.8)).toBeCloseTo(27);
    expect(
      burntIn("aam_long_range", 0, 4) + burntIn("aam_long_range", 4, 5),
    ).toBeCloseTo(55);
  });

  it("is less once a long one only sustains its speed", () => {
    expect(burntIn("aam_long_range", 5, 1)).toBeLessThan(
      burntIn("aam_long_range", 1, 1) / 3,
    );
  });
});

const createFight = () => {
  const missile = {
    follower: {
      position: new Vector3(0, 3000, -10),
      velocity: new Vector3(0, 0, -400),
    },
    kind: "aam_long_range" as const,
    isBurning: false,
  };
  const missiles = new Map<number, ShownMissile>([[7, missile]]);
  const shown = { own: new ShownJet(), foe: new ShownJet(), missiles };
  const trails = new MissileTrails(
    { missiles: 2, puffs: 64, seconds: 30 },
    createFlight(),
  );
  const smoke = trails.mesh.userData.missileSmoke as {
    trails: { burning: boolean }[];
  };
  const fly = (seconds = FRAME) => trails.follow(shown, seconds, 1);

  return { missile, missiles, trails, smoke, fly };
};

describe("the smoke of a missile", () => {
  it("begins as its motor lights, and not as it is let go", () => {
    const { missile, smoke, trails, fly } = createFight();

    fly();
    expect(smoke.trails).toHaveLength(0);
    expect(trails.mesh.visible).toBe(false);

    missile.isBurning = true;
    fly();
    fly();
    expect(smoke.trails).toHaveLength(1);
    expect(trails.mesh.visible).toBe(true);
  });

  it("ends as its motor is out, and stays in the air", () => {
    const { missile, smoke, fly } = createFight();

    missile.isBurning = true;
    fly();
    missile.isBurning = false;
    fly();

    expect(smoke.trails).toHaveLength(1);
    expect(smoke.trails[0]!.burning).toBe(false);
  });

  it("stays when the missile is gone", () => {
    const { missile, missiles, smoke, fly } = createFight();

    missile.isBurning = true;
    fly();
    missiles.clear();
    fly();

    expect(smoke.trails).toHaveLength(1);
    expect(smoke.trails[0]!.burning).toBe(false);
  });

  it("is gone where another moment is shown", () => {
    const { missile, smoke, trails, fly } = createFight();

    missile.isBurning = true;
    fly();
    trails.clearSmoke();
    expect(smoke.trails).toHaveLength(0);

    // It still burns then, and smokes on from there
    fly();
    expect(smoke.trails).toHaveLength(1);
  });
});
