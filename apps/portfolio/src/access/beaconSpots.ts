import { Box3, type Object3D, Vector3 } from "three";
import type { JetSide } from "@/camera/jetSide";
import type { StationName } from "@/router/routes";
import type { OutlineName, Shape } from "./outlined";

const AT_DESK: readonly OutlineName[] = [
  "projects",
  "aircraft",
  "button",
  "jet",
];
const AT_JET: readonly OutlineName[] = ["canopy"];
const NONE: readonly OutlineName[] = [];

/** What has a light on it, for who has no pointer to try things with. */
export const beaconsAt = (
  station: StationName,
  side: JetSide,
): readonly OutlineName[] => {
  if (station === "desk") return AT_DESK;

  // From its other sides the jet is before its canopy, or the window's edge is
  return station === "jet" && side === "front" ? AT_JET : NONE;
};

export const beaconId = (name: OutlineName): string => `beacon-${name}`;

/** A point of the scene, in the frame of a node; null for the scene's. */
export type Spot = { node: Object3D | null; point: Vector3 };

/**
 * Where a thing's light is: at the foot of a screen, which is to be read, on
 * top of the canopy, whose name stands over it, and else in the middle.
 */
export const spotOf = (
  name: OutlineName,
  { node, points, look }: Shape,
): Spot => {
  const box = new Box3().setFromPoints([...points]);
  const point = box.getCenter(new Vector3());

  if (look === "panel") {
    const [first, second] = points.toSorted((one, other) => one.y - other.y);

    point.addVectors(first!, second!).multiplyScalar(0.5);
  } else if (name === "canopy") point.y = box.max.y;

  return { node, point };
};
