import { useInstance } from "@aeronautic/core/react";
import { useEffect } from "react";
import { Group } from "three";
import type { QualityTier } from "@/quality";
import type { ShownFight, ShownMissile } from "../combat/ShownFight";
import { useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import { createFlight, writeAir } from "./airspeed";
import { amounts } from "./amounts";
import { MissileBodies } from "./MissileBodies";
import { MissileMotors } from "./MissileMotors";
import { MissileTrails } from "./MissileTrails";

const createMissiles = (tier: QualityTier) => {
  const group = new Group();
  const air = createFlight();
  const bodies = new MissileBodies();
  const motors = new MissileMotors(tier, air);
  const trails = new MissileTrails(amounts[tier].missileSmoke, air);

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
export const useMissiles = (tier: QualityTier, theatre: Theatre): Missiles => {
  const missiles = useInstance(
    () => createMissiles(tier),
    [tier],
    (made) => made.free(),
  );

  useEffect(() => {
    const clear = (): void => missiles.trails.clearSmoke();
    const stops = [
      theatre.listen({ onCut: clear }),
      // The smoke of the last fight is not of this one
      useDogfight.subscribe(({ stage }, before) => {
        if (stage === "fight" && before.stage !== "fight") clear();
      }),
    ];

    return () => {
      for (const stop of stops) stop();
    };
  }, [theatre, missiles]);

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
