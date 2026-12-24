import { stations } from "virtual:assets";
import type { StationName } from "@/router";
import type { Framing } from "./framing";

/** The width over height past which a window gets the station's wide view. */
const PORTRAIT_ASPECT = 0.8;

const viewNamed = (name: StationName) => {
  if (stations === null) {
    throw new Error("public/models/stations.json is missing");
  }

  return stations[name];
};

/** How a station is framed in a window as wide as this. */
export const framingAt = (name: StationName, aspect: number): Framing => {
  const { wide, portrait } = viewNamed(name);

  return aspect < PORTRAIT_ASPECT ? portrait : wide;
};

/** How far a station is from the jet, whose middle is the scene's. */
export const distanceToJet = (name: StationName): number =>
  Math.hypot(...viewNamed(name).wide.position);
