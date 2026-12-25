import type { Vector3Tuple } from "three";
import { OPEN_DEGREES } from "@/stage/canopyCurves";
import type { StrikeName } from "./strikes";

/** What of the jet moves by itself, and what is heard of it. */
export type MovingPart = {
  name: string;
  /** Any of these moving is the part moving */
  nodes?: readonly string[];
  /** The clip that moves it, for one that has no node of its own */
  clip?: string;
  /** Where it is heard, in metres */
  place: Vector3Tuple;
  /** Its pump's or its motor's tone at full speed */
  hertz: number;
  level: number;
  /** Of its travel, what it goes through in a second at full speed */
  fullSpeed: number;
  /** What is heard as it comes to either end; nothing when left out */
  stop?: StrikeName;
  /** Of its travel, where it comes to a stop: either end when left out */
  stopsAt?: readonly number[];
};

/** What the canopy's hinge allows. */
const CANOPY_TRAVEL_DEGREES = 45;

const wing = (side: "L" | "R", x: number): MovingPart => ({
  name: `surfaces-${side}`,
  nodes: [
    `CTRL_Elevon_Inner_${side}`,
    `CTRL_Elevon_Outer_${side}`,
    `CTRL_DragRudder_Upper_${side}`,
  ],
  place: [x, 0, 6],
  hertz: side === "L" ? 410 : 422,
  level: 0.11,
  fullSpeed: 1.2,
});

export const movingParts: readonly MovingPart[] = [
  {
    name: "canopy",
    nodes: ["CTRL_Canopy_C"],
    place: [0, 1.1, -2.8],
    hertz: 236,
    level: 0.3,
    fullSpeed: 0.3,
    stop: "partStop",
    // Its latches are heard as it shuts, by who moves it
    stopsAt: [OPEN_DEGREES / CANOPY_TRAVEL_DEGREES],
  },
  {
    name: "bay",
    clip: "ANIM_Bay_Open",
    place: [0, -1, -1.8],
    hertz: 158,
    level: 0.42,
    fullSpeed: 0.4,
    stop: "partStop",
  },
  {
    name: "air-brakes",
    nodes: ["CTRL_Airbrake_Wing_L", "CTRL_Airbrake_Wing_R"],
    place: [0, 0.3, 2.5],
    hertz: 205,
    level: 0.32,
    fullSpeed: 0.8,
    stop: "partStop",
  },
  wing("L", -3),
  wing("R", 3),
];
