import type { Vector3Tuple } from "three";
import type { Listener } from "../hearing";

type Place = Readonly<Vector3Tuple>;

/** How a source throws its sound: all of it ahead, and less of it behind. */
export type Cone = {
  facing: Place;
  innerDegrees: number;
  outerDegrees: number;
  outerLevel: number;
};

/** What browsers had before a place was made of parameters. */
type OldPlacing = {
  setPosition?: (x: number, y: number, z: number) => void;
  setOrientation?: (...components: number[]) => void;
};

const face = (panner: PannerNode, cone: Cone): void => {
  const [x, y, z] = cone.facing;

  panner.coneInnerAngle = cone.innerDegrees;
  panner.coneOuterAngle = cone.outerDegrees;
  panner.coneOuterGain = cone.outerLevel;

  if ("orientationX" in panner) {
    panner.orientationX.value = x;
    panner.orientationY.value = y;
    panner.orientationZ.value = z;
  } else (panner as OldPlacing).setOrientation?.(x, y, z);
};

/**
 * Stands a source in the hangar, as two ears would hear it from there.
 * @param meters How near it is as loud as it was made
 */
export const createPanner = (
  context: BaseAudioContext,
  place: Place,
  meters: number,
  cone?: Cone,
): PannerNode => {
  const panner = context.createPanner();
  const [x, y, z] = place;

  panner.panningModel = "HRTF";
  panner.distanceModel = "inverse";
  panner.refDistance = meters;
  if (cone) face(panner, cone);

  if ("positionX" in panner) {
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
  } else (panner as OldPlacing).setPosition?.(x, y, z);

  return panner;
};

/** The parameters of a listener, in the order they are written in. */
const AXES = [
  "positionX",
  "positionY",
  "positionZ",
  "forwardX",
  "forwardY",
  "forwardZ",
  "upX",
  "upY",
  "upZ",
] as const;

/** Less than this, in metres or of a turn, nobody hears. */
const LEAST_MOVE = 0.0005;

/** Has the context hear from where the visitor is. */
export class Ears {
  protected readonly _listener: AudioListener;
  /** None in Firefox, which only has the old way */
  protected readonly _axes: readonly AudioParam[];
  protected readonly _last = new Float64Array(AXES.length).fill(NaN);
  protected readonly _next = new Float64Array(AXES.length);

  constructor(context: BaseAudioContext) {
    const { listener } = context;

    this._listener = listener;
    this._axes =
      "positionX" in listener ? AXES.map((axis) => listener[axis]) : [];
  }

  /** @hot */
  follow({ position, forward, up }: Listener): void {
    const { _next: next, _last: last } = this;
    let isMoved = false;

    for (let i = 0; i < 3; i += 1) {
      next[i] = position[i]!;
      next[i + 3] = forward[i]!;
      next[i + 6] = up[i]!;
    }
    for (let i = 0; i < next.length; i += 1) {
      if (Math.abs(next[i]! - last[i]!) <= LEAST_MOVE) continue;

      isMoved = true;
      last[i] = next[i]!;
      if (this._axes.length > 0) this._axes[i]!.value = next[i]!;
    }
    if (isMoved && this._axes.length === 0) this._followOldWay();
  }

  /** @hot */
  protected _followOldWay(): void {
    const listener = this._listener as unknown as OldPlacing;
    const { _last: at } = this;

    listener.setPosition?.(at[0]!, at[1]!, at[2]!);
    listener.setOrientation?.(at[3]!, at[4]!, at[5]!, at[6]!, at[7]!, at[8]!);
  }
}
