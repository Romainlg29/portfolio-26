import places from "./places.json";

/** Two numbers for each place: along the runway from its middle, and to the right of it. */
type Places = readonly number[];

/**
 * What is round a runway, as `aprons.py` finds it on IGN's map: all in metres
 * along the runway from its middle, and to the right of it.
 */
export type AirfieldPlaces = {
  name: string;
  /** Each an outline, and then the grass within it */
  paved: readonly (readonly Places[])[];
  /** Where jets are parked, of what is paved */
  aprons: readonly (readonly Places[])[];
  /** What is painted for the nose wheel to follow */
  lines: readonly Places[];
  /** Where to wait before the runway, from one side of the taxiway to the other */
  holds: readonly Places[];
  /** The ends of the stands */
  stops: readonly Places[];
  /** Along, to the right, and which way they point: degrees from along to the right */
  planes: readonly (readonly number[])[];
  /** Along, to the right, and how high */
  towers: readonly (readonly number[])[];
  masts: readonly Places[];
  lamps: readonly Places[];
  /** Where the windsocks stand */
  socks: readonly Places[];
};

export const MAST_METERS = 18;

export const placesOf = (name: string): AirfieldPlaces | null =>
  places.find((found) => found.name === name) ?? null;

export const pairsOf = (numbers: Places): readonly [number, number][] =>
  Array.from({ length: numbers.length / 2 }, (_none, index) => [
    numbers[index * 2]!,
    numbers[index * 2 + 1]!,
  ]);

/** Of several lines, or of places that are each alone. */
export const pairsOfAll = (
  all: readonly Places[],
): readonly (readonly [number, number])[] =>
  all.flatMap((numbers) => pairsOf(numbers));
