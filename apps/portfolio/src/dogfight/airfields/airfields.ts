import { Vector3 } from "three";
import * as z from "zod/mini";

const end = z.object({
  /** What is painted on it: the way that a jet lands there, in tens of degrees */
  runway: z.string(),
  east: z.number(),
  south: z.number(),
  heightMeters: z.number(),
});

/** In metres along the runway from its middle, and to the right of it. */
const pad = z.object({
  along: z.tuple([z.number(), z.number()]),
  across: z.tuple([z.number(), z.number()]),
});

const airfield = z.object({
  name: z.string(),
  widthMeters: z.number(),
  ends: z.tuple([end, end]),
  /** The even ground beside that round its runway */
  pads: z.array(pad),
});

/** One of the island's, as `crates/combat/ground/airfields.json` has it. */
export type Airfield = z.infer<typeof airfield>;

export type Pad = z.infer<typeof pad>;

export type RunwayEnd = Airfield["ends"][number];

/** Reads what the rules say of them. */
export const readAirfields = (rules: {
  airfields: () => unknown;
}): readonly Airfield[] => z.array(airfield).parse(rules.airfields());

export const lengthMeters = ({ ends: [from, to] }: Airfield): number =>
  Math.hypot(to.east - from.east, to.south - from.south);

/** A runway from its middle, as the world lies: its first end is where it begins. */
export type RunwayLayout = {
  middle: Vector3;
  long: number;
  /** Half of its width */
  half: number;
  /** Level, from the first end to the second */
  ahead: Vector3;
  /** A place in its plane, from its middle: how far along from its first end, and to the right */
  placeAt: (along: number, aside: number) => Vector3;
};

export const layOut = (field: Airfield): RunwayLayout => {
  const [from, to] = field.ends;
  const long = lengthMeters(field);
  const start = new Vector3(from.east, from.heightMeters, from.south);
  const stop = new Vector3(to.east, to.heightMeters, to.south);
  const middle = start.clone().lerp(stop, 0.5);
  const ahead = stop.clone().sub(start).setY(0).normalize();
  const right = new Vector3(-ahead.z, 0, ahead.x);

  return {
    middle,
    long,
    half: field.widthMeters / 2,
    ahead,
    placeAt: (along, aside) =>
      start
        .clone()
        .lerp(stop, along / long)
        .addScaledVector(right, aside)
        .sub(middle),
  };
};
