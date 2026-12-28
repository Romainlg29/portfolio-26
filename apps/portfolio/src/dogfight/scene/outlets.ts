import { Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";
import { type Part, PARTS } from "../combat/parts";
import { damageLooks } from "./kinds";
import type { ParticleKind } from "./Particles";

/** From this whole down, an engine that still runs burns oil, and shows it. */
const HAZES_UNDER = 0.5;

/** On the belly, under the tank: what is inside the hull is not seen. */
const BODY_TANK = new Vector3(0, -0.9, 2.5);
const LEFT_TANK = new Vector3(-2.8, 0, 2.8);
const RIGHT_TANK = new Vector3(2.8, 0, 2.8);
const LEFT_ENGINE = new Vector3(-0.75, 0.1, 6.4);
const RIGHT_ENGINE = new Vector3(0.75, 0.1, 6.4);

export type Hurt = Pick<ShownJet, "airframe" | "damage">;

type Substance = "fire" | "haze" | "fuel";

/** A place where a jet can give something off. */
export type Outlet = Readonly<{
  substance: Substance;
  /** In the jet's own frame, metres */
  place: Vector3;
  /** From 0, nothing, to 1 */
  strengthOf: (jet: Hurt) => number;
}>;

/** How a haze or a leak looks at its least, and at its most. */
export type Look = Readonly<{ least: ParticleKind; most: ParticleKind }>;

const fire = (index: number, place: Vector3): Outlet => ({
  substance: "fire",
  place,
  strengthOf: ({ damage }) => damage.fires[index]!,
});

/** Only of an engine that turns and does not burn: one that stopped is still. */
const haze = (index: number, engine: Part, place: Vector3): Outlet => {
  const part = PARTS.indexOf(engine);

  return {
    substance: "haze",
    place,
    strengthOf: ({ airframe, damage }) => {
      const wholeness = airframe[part]!;

      if (wholeness <= 0 || damage.fires[index]! > 0) return 0;

      return Math.max(1 - wholeness / HAZES_UNDER, 0);
    },
  };
};

const leak = (index: number, place: Vector3): Outlet => ({
  substance: "fuel",
  place,
  strengthOf: ({ damage }) => damage.leaks[index]!,
});

const bodyLeak = leak(2, BODY_TANK);

/**
 * All that a damaged jet gives off, in the order of `FIRES` and `LEAKS`. Holes
 * in its skin are not here: there is nothing in a wing or a nose to smoke.
 */
export const OUTLETS: readonly Outlet[] = [
  fire(0, LEFT_ENGINE),
  fire(1, RIGHT_ENGINE),
  fire(2, BODY_TANK),
  haze(0, "leftEngine", LEFT_ENGINE),
  haze(1, "rightEngine", RIGHT_ENGINE),
  leak(0, LEFT_TANK),
  leak(1, RIGHT_TANK),
  {
    ...bodyLeak,
    // What runs out of a tank that burns, burns
    strengthOf: (jet) =>
      jet.damage.fires[2]! > 0 ? 0 : bodyLeak.strengthOf(jet),
  },
];

/** What each substance leaves behind in the air. */
export const TRAILS: Readonly<Record<Substance, Look>> = {
  fire: damageLooks.soot,
  haze: damageLooks.haze,
  fuel: damageLooks.fuel,
};

/** A particle's looks that can be written over, to make none for each puff. */
export type MixedKind = Omit<ParticleKind, "color"> & {
  color: [number, number, number];
};

export const createMixedKind = (): MixedKind => ({
  lifeSeconds: 0,
  meters: 0,
  growth: 0,
  drag: 0,
  lengthMeters: 0,
  color: [0, 0, 0],
  glow: 0,
});

const between = (least: number, most: number, share: number): number =>
  least + (most - least) * share;

/**
 * Writes the looks of one puff: the least of them at a strength of 0, the most
 * at 1, and so many times its usual size.
 * @hot
 */
export const mixLook = (
  into: MixedKind,
  { least, most }: Look,
  strength: number,
  size: number,
): MixedKind => {
  into.lifeSeconds = between(least.lifeSeconds, most.lifeSeconds, strength);
  into.meters = between(least.meters, most.meters, strength) * size;
  into.growth = between(least.growth, most.growth, strength) * size;
  into.drag = between(least.drag, most.drag, strength);
  into.lengthMeters = between(least.lengthMeters, most.lengthMeters, strength);
  into.glow = between(least.glow, most.glow, strength);
  for (let i = 0; i < into.color.length; i += 1) {
    into.color[i] = between(least.color[i]!, most.color[i]!, strength);
  }

  return into;
};
