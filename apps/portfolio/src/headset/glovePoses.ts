/** The fingers in their order in a pose, and in the model. */
export const FINGERS = [
  "thumb",
  "index-finger",
  "middle-finger",
  "ring-finger",
  "pinky-finger",
] as const;

/**
 * Ready to point, half open about a switch, closed on it with thumb and finger,
 * round a lever, or at ease.
 */
export type GlovePose = "point" | "reach" | "pinch" | "hold" | "rest";

/** How far a finger's three joints close, and it turns aside, radians. */
type Bend = readonly [number, number, number, number];

/** Each joint of the hand has so many numbers of a pose, one after the other. */
export const BEND_SIZE = 4;
export const POSE_SIZE = FINGERS.length * BEND_SIZE;

const createPose = (...bends: readonly Bend[]): Float32Array =>
  new Float32Array(bends.flat());

/** From how the model lies, which is flat with its fingers out. */
export const POSES: Readonly<Record<GlovePose, Float32Array>> = {
  point: createPose(
    [0.45, 0.45, 0.6, 0.35],
    [0.03, 0.06, 0.04, 0],
    [1.15, 1.35, 0.7, 0],
    [1.2, 1.35, 0.7, 0],
    [1.1, 1.3, 0.7, 0],
  ),
  reach: createPose(
    [0.45, -0.05, 0, 0.3],
    [0.62, 0.7, 0.25, -0.1],
    [0.62, 0.7, 0.3, 0],
    [0.6, 0.65, 0.3, 0],
    [0.55, 0.6, 0.3, 0],
  ),
  // The ends of the thumb and the finger are the width of a switch apart
  pinch: createPose(
    [0.73, -0.05, -0.2, 0.36],
    [0.85, 0.87, 0.3, -0.2],
    [0.95, 0.95, 0.45, 0],
    [1.05, 1, 0.45, 0],
    [1, 1, 0.45, 0],
  ),
  hold: createPose(
    [-0.7, 1.14, 1.15, 0.85],
    [1.1, 0.72, 0.55, 0],
    [1.2, 0.95, 0.7, 0],
    [1.08, 0.9, 0.8, 0],
    [0.64, 0.95, 0.7, 0],
  ),
  rest: createPose(
    [0.15, 0.2, 0.2, 0.1],
    [0.3, 0.35, 0.15, 0],
    [0.4, 0.45, 0.2, 0],
    [0.45, 0.5, 0.2, 0],
    [0.45, 0.5, 0.2, 0],
  ),
};
