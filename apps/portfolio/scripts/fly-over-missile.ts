import type { Vector3 } from "three";
import type { Combat } from "../src/dogfight/combat/Combat";
import type { Place } from "./fly-over-places.ts";

export type Launched = { position: Vector3; velocity: Vector3 };

type Flown = {
  missile?: Place["missile"];
  flares?: Place["flares"];
  /** Seconds until the picture is taken */
  waits: number;
};

/** Runs in the page: the flares and the one missile of a place, which no server knows. */
export const takeMissiles = (): void => {
  const host = globalThis as unknown as {
    dogfight: { combat: Combat };
    missile?: Launched;
    launch?: (flown: Flown, passed: number) => void;
  };
  const { combat } = host.dogfight;
  // How long each pushes hard, and then a little
  const burns = { aam_long_range: [4, 5], aam_short_range: [2.8, 0] } as const;

  const leave = (): Launched => {
    const { position, velocity, attitude } = combat.own;
    const down = velocity.clone().set(0, -1, 0).applyQuaternion(attitude);

    return {
      position: position.clone().addScaledVector(down, 1.2),
      velocity: velocity.clone().addScaledVector(down, 8),
    };
  };

  /** Metres a second it gains each second. */
  const pushAfter = (burning: number, boost: number, all: number): number => {
    if (burning < 0) return 0;
    if (burning < boost) return 170;

    return burning < all ? 60 : -45;
  };

  const flareUp = (flown: Flown): void => {
    const { _listeners: listeners } = combat as unknown as {
      _listeners: Set<(event: object, combat: Combat) => void>;
    };

    flown.flares = undefined;
    for (const listener of listeners) {
      listener({ type: "decoyReleased", by: combat.side }, combat);
    }
  };

  host.launch = (flown, passed) => {
    flown.waits -= passed;
    if (flown.waits <= (flown.flares ?? -Infinity)) flareUp(flown);
    if (!flown.missile) return;

    const { kind, age } = flown.missile;
    const [boost, sustain] = burns[kind];
    const all = boost + sustain;

    if (flown.waits > age) return;

    const burning = age - flown.waits - 0.35;
    const missile = (host.missile ??= leave());
    const { position, velocity } = missile;
    const along = velocity.clone().normalize();

    velocity.addScaledVector(along, pushAfter(burning, boost, all) * passed);
    if (burning > 0.4) {
      velocity.x += 45 * passed;
      velocity.y += 22 * passed;
    }
    position.addScaledVector(velocity, passed);
    combat.missiles.set(9000, {
      follower: missile as never,
      kind,
      isYours: true,
      isGuided: true,
      isBurning: burning >= 0 && burning < all,
    });
  };
};
