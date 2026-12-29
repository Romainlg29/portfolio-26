import type { Vector3 } from "three";

/** A sonic boom, as it goes by who hears it. */
export type Boom = Readonly<{
  /** From there to where the jet was as it made it */
  from: Vector3;
  /** How much the air's pressure jumps */
  pascals: number;
}>;

/** From here on it is as loud as it gets: a jet as fast as sound, some 200 m off. */
const LOUDEST_PASCALS = 1200;
/** An ear hears less of a difference than there is. */
const HEARS = 0.6;

/** How loud it is, up to 1, and how hard it shakes what is there. */
export const boomShareOf = ({ pascals }: Pick<Boom, "pascals">): number =>
  Math.min((pascals / LOUDEST_PASCALS) ** HEARS, 1);
