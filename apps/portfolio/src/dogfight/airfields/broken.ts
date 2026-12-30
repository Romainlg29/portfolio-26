/** The nose wheel, the left and the right one, in the order of `WHEELS`. */
type OfEach = readonly [nose: number, left: number, right: number];

/** What of a jet's wheels is whole: by itself for one's own, all in one for others. */
export type Broken = Readonly<{
  legs?: OfEach;
  tyres?: OfEach;
  broken?: number;
}>;

const TYRES_FROM = 3;

/**
 * Which are gone, a bit for each leg and then for each tyre, as `Systems::broken`
 * of the rules has it.
 * @hot
 */
export const brokenIn = ({ legs, tyres, broken = 0 }: Broken): number => {
  let bits = broken;

  if (!legs || !tyres) return bits;

  for (let index = 0; index < legs.length; index += 1) {
    if (legs[index]! <= 0) bits |= 1 << index;
    if (tyres[index]! <= 0) bits |= 1 << (TYRES_FROM + index);
  }

  return bits;
};

/** @hot */
export const hasLostLeg = (broken: number, index: number): boolean =>
  (broken & (1 << index)) !== 0;

/** @hot */
export const hasBurst = (broken: number, index: number): boolean =>
  (broken & (1 << (TYRES_FROM + index))) !== 0;
