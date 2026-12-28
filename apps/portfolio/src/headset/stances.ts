import { stations } from "virtual:assets";
import { MathUtils, Vector3 } from "three";
import { framingAt, type ViewName } from "@/camera/stations";
import { FLOOR_METERS } from "@/hangar/layout";
import { SEAT_EYE, seatOffset } from "./seatPlace";

/** Where the visitor's eyes are, and which way is ahead of them. */
export type Stance = { eye: Vector3; yawRadians: number };

const WIDE = 16 / 9;
/** How high the eyes are over the floor, of who stands. */
const LOWEST_EYE_METERS = 1.1;
const HIGHEST_EYE_METERS = 1.5;
/** Before the two monitors, as far as from one's own. */
const FROM_MONITORS_METERS = 0.75;
const MONITORS = ["screen-left", "screen-right"] as const;

/** Which way a head turns to look along a direction, to the left. */
export const yawAlong = ({ x, z }: Pick<Vector3, "x" | "z">): number =>
  Math.atan2(-x, -z);

const facing = (eye: Vector3, target: Vector3): Stance => ({
  eye,
  yawRadians: yawAlong(target.clone().sub(eye)),
});

/** Sat between the monitors: the page's own camera reads one at a time. */
const atMonitors = (): Stance => {
  const target = new Vector3();
  const back = new Vector3();

  for (const name of MONITORS) {
    const { position, target: glass } = stations![name].wide;

    target.addScaledVector(new Vector3(...glass), 1 / MONITORS.length);
    back.add(new Vector3(...position).sub(new Vector3(...glass)));
  }

  return facing(back.setLength(FROM_MONITORS_METERS).add(target), target);
};

/**
 * Where a headset puts its wearer for a view. The page's camera may hang under
 * the roof, or lie on the floor: a visitor has their feet on it.
 */
export const stanceOf = (view: ViewName): Stance => {
  if (view === "console") return atMonitors();
  if (view === "cockpit") {
    return { eye: seatOffset(new Vector3()).add(SEAT_EYE), yawRadians: 0 };
  }

  const { position, target } = framingAt(view, WIDE);
  const eye = new Vector3(...position);

  eye.y = MathUtils.clamp(
    eye.y,
    FLOOR_METERS + LOWEST_EYE_METERS,
    FLOOR_METERS + HIGHEST_EYE_METERS,
  );

  return facing(eye, new Vector3(...target));
};
