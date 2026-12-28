import { useInstance } from "@aeronautic/core/react";
import { Group } from "three";
import type { QualityTier } from "@/quality";
import type { ShownFight, ShownMissile } from "../combat/ShownFight";
import type { Theatre } from "../replay/Theatre";
import { createFlight, writeAir } from "./airspeed";
import { amountsOf } from "./amounts";
import { MissileBodies } from "./MissileBodies";
import { MissileMotors } from "./MissileMotors";
import { MissileTrails } from "./MissileTrails";
import type { StoreShapes } from "./storeShapes";
import { useSmokeClearing } from "./useSmokeClearing";

const createMissiles = (tier: QualityTier, shapes: StoreShapes) => {
  const group = new Group();
  const air = createFlight();
  const bodies = new MissileBodies(shapes);
  const motors = new MissileMotors(tier, air);
  const trails = new MissileTrails(amountsOf(tier).missileSmoke, air);

  group.add(bodies, motors, trails, trails.mesh);

  return {
    /** All of them, to be in the scene */
    group,
    air,
    bodies,
    motors,
    trails,
    free: () => {
      bodies.dispose();
      motors.free();
      trails.free();
    },
  };
};

type Missiles = ReturnType<typeof createMissiles>;

/** The missiles, the flames of their motors and the smoke that those leave. */
export const useMissiles = (
  tier: QualityTier,
  theatre: Theatre,
  shapes: StoreShapes,
): Missiles => {
  const missiles = useInstance(
    () => createMissiles(tier, shapes),
    [tier, shapes],
    (made) => made.free(),
  );

  useSmokeClearing(missiles.trails, theatre);

  return missiles;
};

/**
 * @param missiles What draws them
 * @param shown What is in the air
 * @param seconds What went by for what is shown
 * @param pace How fast time goes by in it
 * @hot
 */
export const followMissiles = (
  { air, bodies, motors, trails }: Missiles,
  shown: ShownFight,
  seconds: number,
  pace: number,
): void => {
  // One air for all of them: that of the last that burns, or the visitor's
  let latest: ShownFight["own"] | ShownMissile["follower"] = shown.own;

  for (const { follower, isBurning } of shown.missiles.values()) {
    if (isBurning) latest = follower;
  }
  writeAir(air, latest.position.y, latest.velocity.length());
  bodies.follow(shown);
  motors.follow(shown, pace);
  trails.follow(shown, seconds, pace);
};
