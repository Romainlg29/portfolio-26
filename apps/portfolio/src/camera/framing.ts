import { MathUtils, Vector3, type Vector3Tuple } from "three";

/** Where the camera is, what it looks at, and its vertical field of view. */
export type Framing = {
  position: Vector3Tuple;
  target: Vector3Tuple;
  fov: number;
  /** How far the eye may lean each way, in metres along the camera's axes */
  motion: { right: number; up: number; forward: number };
};

/** A flat screen in the scene: its centre, the way it faces and its size. */
export type ScreenPlacement = {
  center: Vector3Tuple;
  normal: Vector3Tuple;
  widthMeters: number;
  heightMeters: number;
};

const PORTRAIT_REFERENCE_ASPECT = 9 / 19.5;
const WIDE_REFERENCE_ASPECT = 16 / 9;
const WIDEST_FOV_DEGREES = 84;
/** How much of what is across a view may go in a window narrower than it. */
const KEPT_ACROSS = 0.7;

const halfTangent = (degrees: number): number =>
  Math.tan(MathUtils.degToRad(degrees) / 2);

/**
 * Fits a view into a window narrower than the one it was framed for: what was
 * in view across stays in view, but for its edges, by opening the field.
 */
export const fitFraming = (framing: Framing, aspect: number): Framing => {
  const reference =
    aspect < 1 ? PORTRAIT_REFERENCE_ASPECT : WIDE_REFERENCE_ASPECT;
  const narrowing = (reference * KEPT_ACROSS) / aspect;

  if (narrowing <= 1) return framing;

  const widest = Math.max(framing.fov, WIDEST_FOV_DEGREES);
  const opened = Math.atan(halfTangent(framing.fov) * narrowing) * 2;

  return { ...framing, fov: Math.min(widest, MathUtils.radToDeg(opened)) };
};

const SCREEN_FOV_DEGREES = 32;
const SCREEN_MOTION = { right: 0.02, up: 0.015, forward: 0 };

/**
 * Stands the camera square to a screen, so it fills the window but for a
 * margin: how a monitor is read on a phone.
 * @param clear How much of the window's height the overlay leaves free
 */
export const frameScreen = (
  screen: ScreenPlacement,
  aspect: number,
  clear = 1,
): Framing => {
  const margin = 1.08;
  const tangent = halfTangent(SCREEN_FOV_DEGREES);
  const distance = Math.max(
    (screen.heightMeters * margin) / (2 * tangent * clear),
    (screen.widthMeters * margin) / (2 * tangent * aspect),
  );
  const center = new Vector3(...screen.center);
  const position = new Vector3(...screen.normal)
    .normalize()
    .multiplyScalar(distance)
    .add(center);

  return {
    position: position.toArray(),
    target: center.toArray(),
    fov: SCREEN_FOV_DEGREES,
    motion: SCREEN_MOTION,
  };
};

const UP = new Vector3(0, 1, 0);

/** Turns a view to its right, from where it stands. */
export const turnFraming = (framing: Framing, degrees: number): Framing => {
  const position = new Vector3(...framing.position);
  const target = new Vector3(...framing.target)
    .sub(position)
    .applyAxisAngle(UP, -MathUtils.degToRad(degrees))
    .add(position);

  return { ...framing, target: target.toArray() };
};

const blendPoints = (
  from: Vector3Tuple,
  to: Vector3Tuple,
  share: number,
): Vector3Tuple => [
  MathUtils.lerp(from[0], to[0], share),
  MathUtils.lerp(from[1], to[1], share),
  MathUtils.lerp(from[2], to[2], share),
];

/** A framing part of the way from one to another. */
export const blendFramings = (
  from: Framing,
  to: Framing,
  share: number,
): Framing => ({
  position: blendPoints(from.position, to.position, share),
  target: blendPoints(from.target, to.target, share),
  fov: MathUtils.lerp(from.fov, to.fov, share),
  motion: to.motion,
});
