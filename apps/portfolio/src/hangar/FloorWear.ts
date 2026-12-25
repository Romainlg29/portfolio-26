import {
  exp,
  float,
  fwidth,
  positionWorld,
  smoothstep,
  uv,
  vec2,
} from "three/tsl";
import type { Node } from "three/webgpu";

/** What one of the floor's tiles covers; the slabs are poured as wide. */
export const FLOOR_TILE_METERS = 7;
/** A saw cut between two slabs, with its seal. */
const JOINT_METERS = 0.009;

/** Half a tyre's width on the floor, and how soft its edges are. */
const TYRE_METERS = 0.11;
const TYRE_EDGE_METERS = 0.05;
/** Where the jet's wheels stand: it came in from the doors, down the hangar. */
const MAIN_WHEEL = { across: 1.58, along: 2.55 };
const NOSE_WHEEL_ALONG = -6.35;
/** What touches the floor there: half its size, and how far off the axle. */
const MAIN_FOOT = { across: 0.13, along: 0.12 };
const NOSE_FOOT = { across: 0.17, along: 0.08 };
const CHOCK = { across: 0.165, along: 0.08 };
const MAIN_CHOCK_ALONG = 0.43;
const NOSE_CHOCK_ALONG = 0.36;
/** The shadow where two things touch: gone in 0.15 m, and black at first. */
const CONTACT_METERS = 0.045;
const CONTACT_DARK = 0.94;
/** The soft one round a wheel, half of it 0.2 m out. */
const SOFT_METERS = 0.3;
const SOFT_DARK = 0.42;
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

type Size = { across: number; along: number };

/** How far a place is from a rectangle on the floor, 0 on it. */
const awayFrom = (
  place: Node<"vec2">,
  { across, along }: Size,
): Node<"float"> => place.abs().sub(vec2(across, along)).max(0).length();

/** The shadow of a wheel and its two chocks, from the wheel's own middle. */
const shadowOfWheel = (
  place: Node<"vec2">,
  foot: Size,
  chockAlong: number,
): Node<"float"> => {
  const chock = vec2(place.x, place.y.abs().sub(chockAlong));
  const byWheel = awayFrom(place, foot);
  const nearest = byWheel.min(awayFrom(chock, CHOCK));
  const contact = exp(nearest.div(-CONTACT_METERS)).mul(CONTACT_DARK);
  const soft = exp(byWheel.div(SOFT_METERS).pow(2).negate()).mul(SOFT_DARK);

  return contact.oneMinus().mul(soft.oneMinus());
};

/**
 * Of the light on the floor, what is left under the jet's wheels and beside
 * them: the baked map is too coarse to show them touch it.
 */
export const openByWheels = (): Node<"float"> => {
  const { x, z } = positionWorld;
  const main = vec2(x.abs().sub(MAIN_WHEEL.across), z.sub(MAIN_WHEEL.along));
  const nose = vec2(x, z.sub(NOSE_WHEEL_ALONG));

  return shadowOfWheel(main, MAIN_FOOT, MAIN_CHOCK_ALONG).mul(
    shadowOfWheel(nose, NOSE_FOOT, NOSE_CHOCK_ALONG),
  );
};
