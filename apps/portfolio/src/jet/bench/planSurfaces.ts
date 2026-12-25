import {
  type ControlSurface,
  default_control_mixing,
  find_surfaces,
  mix_surface,
} from "@aeronautic/controls";
import type { FlightValues } from "@aeronautic/core";
import { type Object3D, Vector3 } from "three";
import { meshesOf } from "@/scene/meshesOf";

/** A part of the jet that moves, seen from above. */
export type PlanSurface = {
  part: ControlSurface;
  /** Its corners, `x, z` in metres, going round it */
  outline: readonly (readonly [number, number])[];
};

type Place = readonly [number, number];

/** Whether the way from one place to a third passes left of the second. */
const turnOf = (from: Place, by: Place, to: Place): number =>
  (by[0] - from[0]) * (to[1] - from[1]) - (by[1] - from[1]) * (to[0] - from[0]);

/** One side of the shape round places that are in order. */
const halfRound = (places: readonly Place[]): Place[] => {
  const side: Place[] = [];

  for (const place of places) {
    while (side.length > 1 && turnOf(side.at(-2)!, side.at(-1)!, place) <= 0) {
      side.pop();
    }
    side.push(place);
  }

  return side.slice(0, -1);
};

/** The smallest shape without a hollow that holds all the places. */
export const outlineOf = (places: readonly Place[]): Place[] => {
  const ordered = places.toSorted(
    (first, second) => first[0] - second[0] || first[1] - second[1],
  );

  return [...halfRound(ordered), ...halfRound(ordered.toReversed())];
};

const placesOf = (part: Object3D): Place[] => {
  const point = new Vector3();

  return meshesOf(part).flatMap((mesh) => {
    const { position } = mesh.geometry.attributes;

    return Array.from({ length: position!.count }, (_place, index): Place => {
      point
        .fromBufferAttribute(position!, index)
        .applyMatrix4(mesh.matrixWorld);

      return [point.x, point.z];
    });
  });
};

/** What the stick, the pedals and the air brake move. */
const MARKED = new Set<string>(["elevon", "airbrake", "drag_rudder"]);

/** Finds what moves on the jet's wings, by the names its controls use. */
export const tracePlanSurfaces = (model: Object3D): PlanSurface[] => {
  // Finding them poses them, and the jet of the scene is not to be touched
  const copy = model.clone(true);

  copy.updateWorldMatrix(true, true);

  return find_surfaces(copy, { names: false })
    .filter(({ kind }) => MARKED.has(kind))
    .map((part) => ({ part, outline: outlineOf(placesOf(part.node)) }));
};

const MIXING = default_control_mixing();

/** How far a part is out of its place, -1 to 1, by the jet's own mixing. */
export const shareOut = (
  part: ControlSurface,
  values: Readonly<FlightValues>,
): number => {
  const value = mix_surface(part, values, MIXING) ?? 0;

  return value / (value < 0 ? -part.min : part.max);
};
