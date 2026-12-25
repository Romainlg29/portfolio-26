import { stations } from "virtual:assets";
import type { Route, StationName } from "@/router";
import type { Framing } from "./framing";
import type { JetSide } from "./jetSide";

/** Every place the camera has: a station, or a side of the jet. */
export type ViewName = StationName | "jet-bay" | "jet-rear";

const SIDES: Readonly<Record<JetSide, ViewName>> = {
  front: "jet",
  bay: "jet-bay",
  rear: "jet-rear",
};

/** Where the camera stands for an address: at the jet, on the side chosen. */
export const viewOf = ({ station }: Route, side: JetSide): ViewName =>
  station === "jet" ? SIDES[side] : station;

/** The width over height past which a window gets the station's wide view. */
const PORTRAIT_ASPECT = 0.8;

const viewNamed = (name: ViewName) => {
  if (stations === null) {
    throw new Error("public/models/stations.json is missing");
  }

  return stations[name];
};

/** How a view is framed in a window as wide as this. */
export const framingAt = (name: ViewName, aspect: number): Framing => {
  const { wide, portrait } = viewNamed(name);

  return aspect < PORTRAIT_ASPECT ? portrait : wide;
};

/** How far a station is from the jet, whose middle is the scene's. */
export const distanceToJet = (name: StationName): number =>
  Math.hypot(...viewNamed(name).wide.position);
