import { Vector3 } from "three";
import type { JetSide } from "@/camera";

/** A part named on the picture: where it is, and where its name goes. */
export type Callout = {
  id: string;
  label: string;
  /** In the jet's frame, metres */
  at: Vector3;
  /** From the part to its name, in pixels */
  toLabel: readonly [number, number];
};

/** What is named on each side of the jet, where it can be seen from. */
export const callouts: Readonly<Record<JetSide, readonly Callout[]>> = {
  front: [
    {
      id: "nose",
      label: "Nose",
      at: new Vector3(0, -0.03, -8.9),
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
  ],
  bay: [
    {
      id: "missile",
      label: "Missile",
      at: new Vector3(-0.1, -0.6, -2.2),
      toLabel: [130, -70],
    },
    {
      id: "bay-door",
      label: "Bay door",
      at: new Vector3(0.55, -1.2, -2.4),
      toLabel: [-90, 90],
    },
  ],
  rear: [
    {
      id: "nozzle",
      label: "Nozzle",
      at: new Vector3(-0.75, 0.5, 6.7),
      toLabel: [-110, -90],
    },
    {
      id: "deck",
      label: "Tail deck",
      at: new Vector3(0, -0.1, 7.6),
      toLabel: [30, 70],
    },
    {
      id: "elevon",
      label: "Elevon",
      at: new Vector3(-3, 0, 6.3),
      toLabel: [-84, 64],
    },
  ],
};

export const calloutElementId = (id: string): string => `callout-${id}`;
