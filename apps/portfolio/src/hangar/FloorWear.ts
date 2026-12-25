import { float, fwidth, positionWorld, smoothstep, uv, vec2 } from "three/tsl";
import type { Node } from "three/webgpu";

/** What one of the floor's tiles covers; the slabs are poured as wide. */
export const FLOOR_TILE_METERS = 7;
/** A saw cut between two slabs, with its seal. */
const JOINT_METERS = 0.009;

/** Half a tyre's width on the floor, and how soft its edges are. */
const TYRE_METERS = 0.11;
const TYRE_EDGE_METERS = 0.05;
/** Where the jet's wheels stand: it came in from the doors, down the hangar. */
const MAIN_WHEEL = { across: 1.44, along: 2.55 };
const NOSE_WHEEL_ALONG = -6.35;
/** An old turn of the tug, past the nose: a ring's middle and radius. */
const TURN_MIDDLE = { x: -16, z: -8 };
const TURN_RADIUS_METERS = 12.6;
/** Half the way between the tug's wheels. */
const TUG_METERS = 0.62;

/**
 * How much of a pixel the joints cover. It is its true share however far they
 * are: a line at least a pixel wide would be a grid drawn on the floor.
 */
export const jointsOnFloor = (): Node<"float"> => {
  const meters = uv().mul(FLOOR_TILE_METERS);
  const away = uv().add(0.5).fract().sub(0.5).abs().mul(FLOOR_TILE_METERS);
  const pixel = fwidth(meters).max(0.0005);
  const half = JOINT_METERS / 2;
  const covered = away
    .add(pixel.mul(0.5))
    .min(half)
    .sub(away.sub(pixel.mul(0.5)).max(-half))
    .max(0)
    .div(pixel);

  return covered.x.max(covered.y);
};

const tyre = (awayMeters: Node<"float">): Node<"float"> =>
  smoothstep(
    TYRE_METERS - TYRE_EDGE_METERS,
    TYRE_METERS + TYRE_EDGE_METERS,
    awayMeters.abs(),
  ).oneMinus();

/**
 * The rubber the jet's tyres and the tug's left on the floor.
 * @param haze The floor's own clouds, -1 to 1: they are worn off in patches
 */
export const tyreMarks = (haze: Node<"float">): Node<"float"> => {
  const { x, z } = positionWorld;
  // Nobody tows an aircraft in a straight line
  const drift = z.mul(0.35).sin().mul(0.05);
  const across = x.add(drift);
  const main = tyre(across.abs().sub(MAIN_WHEEL.across)).mul(
    smoothstep(MAIN_WHEEL.along, MAIN_WHEEL.along + 1, z),
  );
  const nose = tyre(across.abs().sub(0.16)).mul(
    smoothstep(NOSE_WHEEL_ALONG, NOSE_WHEEL_ALONG + 1, z),
  );
  const ring = vec2(x.sub(TURN_MIDDLE.x), z.sub(TURN_MIDDLE.z))
    .length()
    .sub(TURN_RADIUS_METERS);
  const tug = tyre(ring.abs().sub(TUG_METERS));

  return float(main)
    .max(nose.mul(0.6))
    .max(tug.mul(0.7))
    .mul(haze.mul(0.6).add(0.65).saturate());
};
