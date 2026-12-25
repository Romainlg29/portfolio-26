import { mix } from "./curves";
import { type CameraPose, POSE_SIZE } from "./climbPath";
import {
  DARK_SECONDS,
  type Fling,
  flingCanopy,
  lookDownShare,
  riseMeters,
  ROCKET_SECONDS,
  WAKING_SECONDS,
} from "./ejectionCurves";

/** At the top: a little behind the seat, for the nose to stay up the window. */
const DRIFT = { across: -1.1, back: 5.4 };
/** The jet's middle, about, seen from up there. */
const LOOKED_DOWN_AT = [0.05, -0.6, -2.2] as const;
const WIDEST_FOV = 74;

const EYE_Y = 1;
const EYE_Z = 2;
const TARGET = 3;
const FOV = 6;

/** What an ejection comes to, once each. */
export type EjectionMoment = "rocket" | "dark" | "awake";

const MOMENTS: readonly { at: number; moment: EjectionMoment }[] = [
  { at: ROCKET_SECONDS, moment: "rocket" },
  { at: DARK_SECONDS, moment: "dark" },
  { at: WAKING_SECONDS, moment: "awake" },
];

/**
 * Writes where the head is, thrown out of its seat.
 * @hot
 */
export const poseEjected = (
  seconds: number,
  seat: CameraPose,
  into: CameraPose,
): void => {
  const rise = riseMeters(seconds);
  const drift = rise / riseMeters(DARK_SECONDS);
  const turned = lookDownShare(seconds);

  for (let i = 0; i < POSE_SIZE; i += 1) into[i] = seat[i]!;
  into[0] = seat[0]! + DRIFT.across * drift;
  into[EYE_Y] = seat[EYE_Y]! + rise;
  into[EYE_Z] = seat[EYE_Z]! + DRIFT.back * drift;
  for (let axis = 0; axis < 3; axis += 1) {
    const ahead = seat[TARGET + axis]! + (axis === 1 ? rise : 0);

    into[TARGET + axis] = mix(ahead, LOOKED_DOWN_AT[axis]!, turned);
  }
  into[FOV] = mix(seat[FOV]!, WIDEST_FOV, turned);
};

/** One ejection: how long it has lasted, and where the canopy has flown. */
export class Ejection {
  seconds = 0;
  isOn = false;
  readonly fling: Fling = { up: 0, back: 0, tumbleRadians: 0 };

  start(): void {
    this.seconds = 0;
    this.isOn = true;
    flingCanopy(0, this.fling);
  }

  /** Straight to the dark. */
  skip(): void {
    this.seconds = Math.max(this.seconds, DARK_SECONDS);
  }

  /** All is back in its place. */
  end(): void {
    this.isOn = false;
    flingCanopy(0, this.fling);
  }

  /**
   * Goes on by a frame.
   * @returns What it has come to in this frame, if anything
   * @hot
   */
  step(deltaSeconds: number): EjectionMoment | null {
    const before = this.seconds;
    let reached: EjectionMoment | null = null;

    this.seconds += deltaSeconds;
    flingCanopy(this.seconds, this.fling);
    for (const { at, moment } of MOMENTS) {
      if (before < at && this.seconds >= at) reached = moment;
    }

    return reached;
  }
}

/** The one there is a seat for. */
export const ejection = new Ejection();
