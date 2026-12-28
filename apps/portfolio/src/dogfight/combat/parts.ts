/** What can break on a jet, in the order that the server tells of them. */
export const PARTS = [
  "leftWing",
  "rightWing",
  "leftEngine",
  "rightEngine",
  "nose",
] as const;

export const ENGINES = ["leftEngine", "rightEngine"] as const;

export type Part = (typeof PARTS)[number];

/** How whole each part is, from 1 to 0, in the order of `PARTS`. */
export type Airframe = readonly [number, number, number, number, number];

export const WHOLE: Airframe = [1, 1, 1, 1, 1];

/** What is inside or moves, in the order that the server tells of it. */
export const SYSTEMS = [
  "leftElevon",
  "rightElevon",
  "rudders",
  "leftTank",
  "rightTank",
  "bodyTank",
  "hydraulics",
  "avionics",
  "pilot",
] as const;

export type System = (typeof SYSTEMS)[number];

/** Where it can burn, and where fuel can run out, in the server's order. */
export const FIRES = ["leftEngine", "rightEngine", "bodyTank"] as const;
export const LEAKS = ["leftTank", "rightTank", "bodyTank"] as const;

/** What a jet suffers from besides the five parts of its airframe. */
export type Damage = Readonly<{
  /** How whole each is, from 1 to 0, in the order of `SYSTEMS` */
  systems: readonly number[];
  /** How hard it burns, from 0 to 1, in the order of `FIRES` */
  fires: readonly number[];
  /** How fast fuel runs out, from 0 to 1, in the order of `LEAKS` */
  leaks: readonly number[];
}>;

export const NO_DAMAGE: Damage = {
  systems: SYSTEMS.map(() => 1),
  fires: FIRES.map(() => 0),
  leaks: LEAKS.map(() => 0),
};

export const systemOf = (damage: Damage, system: System): number =>
  damage.systems[SYSTEMS.indexOf(system)]!;

export const wholenessOf = (airframe: Airframe, part: Part): number =>
  airframe[PARTS.indexOf(part)]!;

/** Whether it broke off, or stopped for good. */
export const isLost = (airframe: Airframe, part: Part): boolean =>
  wholenessOf(airframe, part) <= 0;
