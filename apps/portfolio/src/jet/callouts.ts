import { Vector3 } from "three";

/** A part named on the picture: where it is, and where its name goes. */
type Callout = {
  id: string;
  label: string;
  /** In the jet's frame, metres */
  at: Vector3;
  /** From the part to its name, in pixels */
  toLabel: readonly [number, number];
};

export const callouts: readonly Callout[] = [
  {
    id: "nose",
    label: "Nose",
    at: new Vector3(0, -0.12, -9.4),
    toLabel: [26, -58],
  },
  {
    id: "intake",
    label: "Intake",
    at: new Vector3(-1.5, 0.05, -2.9),
    toLabel: [18, -40],
  },
  {
    id: "wing",
    label: "Wing",
    at: new Vector3(-2.1, 0.045, -0.75),
    toLabel: [24, -58],
  },
  {
    id: "bay",
    label: "Weapon bay",
    at: new Vector3(-0.44, -0.95, -1.4),
    toLabel: [38, 66],
  },
];

export const calloutElementId = (id: string): string => `callout-${id}`;
