import type { Vector3 } from "three";
import type { GroundHeight } from "../combat/wreckOf";
import { type Airfield, layOut } from "./airfields";
import { type AirfieldPlaces, MAST_METERS, pairsOfAll } from "./places";

/** They stand beside the runway, on short legs. */
const ASIDE_METERS = 1.5;
const OVER_METERS = 0.5;
/** How many mark each end. */
const END_LAMPS = 12;

/** What a lamp is, as the shader has it. */
export const KIND = { edge: 0, end: 1, slope: 2, taxi: 3, flood: 4 } as const;

/** Four beside the runway tell how steep the way down is: white from above each angle. */
export const SLOPE = {
  alongMeters: 300,
  asideMeters: 15,
  apartMeters: 9,
  degrees: [2.5, 2.83, 3.17, 3.5],
  larger: 1.7,
} as const;

/** One that is made: from the runway's middle, as the world lies. */
export type Lamp = {
  place: Vector3;
  kind: (typeof KIND)[keyof typeof KIND];
  /** The way of those that it is for */
  way: Vector3;
  /** What else its kind goes by: how far along it is, or an angle */
  value: number;
};

/** Those of a runway, for who lands on it. */
export const placeLamps = (
  field: Airfield,
  everyMeters: number,
): readonly Lamp[] => {
  const { long, half, ahead, placeAt } = layOut(field);
  const back = ahead.clone().negate();
  const lamps: Lamp[] = [];
  const put = (
    along: number,
    aside: number,
    lamp: Omit<Lamp, "place">,
  ): void => {
    const place = placeAt(along, aside);

    place.y += OVER_METERS;
    lamps.push({ place, ...lamp });
  };

  for (let along = 0; along <= long; along += everyMeters) {
    for (const side of [-1, 1]) {
      put(along, side * (half + ASIDE_METERS), {
        kind: KIND.edge,
        way: ahead,
        value: along,
      });
    }
  }
  for (const isFirst of [true, false]) {
    const way = isFirst ? ahead : back;
    const toAlong = (meters: number): number =>
      isFirst ? meters : long - meters;

    for (let index = 0; index < END_LAMPS; index += 1) {
      put(toAlong(-1), (index / (END_LAMPS - 1) - 0.5) * half * 2, {
        kind: KIND.end,
        way,
        value: 0,
      });
    }
    for (const [index, degrees] of SLOPE.degrees.entries()) {
      const aside = half + SLOPE.asideMeters + index * SLOPE.apartMeters;

      // To the left of those who land
      put(toAlong(SLOPE.alongMeters), isFirst ? -aside : aside, {
        kind: KIND.slope,
        way,
        value: Math.tan((degrees * Math.PI) / 180),
      });
    }
  }

  return lamps;
};

/** Beside the taxiways, and on the masts over where jets are parked. */
export const placeFieldLamps = (
  field: Airfield,
  { lamps, masts }: AirfieldPlaces,
  heightAt: GroundHeight,
): readonly Lamp[] => {
  const { ahead, long, middle, placeAt } = layOut(field);
  const lampAt =
    (kind: Lamp["kind"], over: number) =>
    ([along, aside]: readonly [number, number]): Lamp => {
      const place = placeAt(along + long / 2, aside);

      place.y = heightAt(place.x + middle.x, place.z + middle.z) - middle.y;
      place.y += over;

      return { place, kind, way: ahead, value: 0 };
    };

  return [
    ...pairsOfAll(lamps).map(lampAt(KIND.taxi, OVER_METERS)),
    ...pairsOfAll(masts).map(lampAt(KIND.flood, MAST_METERS)),
  ];
};
