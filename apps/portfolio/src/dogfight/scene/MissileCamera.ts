import { type PerspectiveCamera, Vector3 } from "three";
import type { Watched } from "../combat/MissileWatch";
import type { GroundHeight } from "../combat/wreckOf";

/** Of the picture's height, on a wide screen and on an upright one. */
export const WIDE_DEGREES = 52;
const TALL_DEGREES = 72;
type Stand = { behind: number; aside: number; up: number };
type Stands = Readonly<Record<"chase" | "after", Stand>>;
/** Where it flies on a wide picture, and on one that is no wider than high. */
export type CameraStands = Readonly<{ wide: Stands; narrow: Stands }>;

/**
 * Close behind it, over it and beside it: right behind it there would be nothing
 * to see but its fire and its smoke. Once it is gone, far enough for the fire to
 * be in the picture.
 */
const WIDE: Stands = {
  chase: { behind: 6, aside: 3.4, up: 2.6 },
  after: { behind: 55, aside: 12, up: 10 },
};
/** In a picture no wider than it is high, both would be cut off at the side. */
const NARROW: Stands = {
  chase: { behind: 7.5, aside: 1.3, up: 2.6 },
  after: { behind: 95, aside: 12, up: 16 },
};
const BEHIND_MISSILE: CameraStands = { wide: WIDE, narrow: NARROW };

/** Behind a jet: all of its wings, and what is before it. */
export const BEHIND_JET: CameraStands = {
  wide: {
    chase: { behind: 34, aside: 0.01, up: 8 },
    after: { behind: 120, aside: 25, up: 35 },
  },
  narrow: {
    chase: { behind: 48, aside: 0.01, up: 11 },
    after: { behind: 170, aside: 25, up: 45 },
  },
};

const LOOKS_AHEAD_METERS = 60;
/** How soon it follows a turn of the missile. */
const FOLLOWS_SECONDS = 0.18;
const LOWEST_METERS = 3;

const UP = new Vector3(0, 1, 0);
const direction = new Vector3();
const aside = new Vector3();
const place = new Vector3();
const target = new Vector3();

/** A missile to follow, now or in a replay. */
export type ChasedMissile = {
  readonly position: Vector3;
  readonly velocity: Vector3;
  /** Whether it is gone, and only the place where it ended is looked at */
  readonly isOver: boolean;
};

/** Flies along behind a missile, and stays back where it ends. */
export class MissileCamera {
  protected readonly _along = new Vector3();
  protected readonly _groundHeight: GroundHeight;
  protected readonly _chased = {
    position: new Vector3(),
    velocity: new Vector3(),
    isOver: false,
  };
  protected _isNew = true;

  protected readonly _stands: CameraStands;

  /** @param groundHeight Metres over the sea, at x and z */
  constructor(groundHeight: GroundHeight, stands = BEHIND_MISSILE) {
    this._stands = stands;
    this._groundHeight = groundHeight;
  }

  /**
   * Follows one that the visitor watches.
   * @param middle What the scene has at its middle: the visitor's jet
   * @hot
   */
  watch(
    camera: PerspectiveCamera,
    { missile: { follower }, endedSeconds }: Watched,
    middle: Vector3,
    seconds: number,
  ): void {
    const { _chased: chased } = this;

    chased.position = follower.position;
    chased.velocity = follower.velocity;
    chased.isOver = endedSeconds !== null;
    this.place(camera, chased, middle, seconds);
  }

  /** Begins anew behind the next one that it is given. */
  cut(): void {
    this._isNew = true;
  }

  /**
   * @param middle What the scene has at its middle: the visitor's jet
   * @hot
   */
  place(
    camera: PerspectiveCamera,
    { position, velocity, isOver }: ChasedMissile,
    middle: Vector3,
    seconds: number,
  ): void {
    const { wide, narrow } = this._stands;
    const stands = camera.aspect > 1 ? wide : narrow;
    const { behind, aside: beside, up } = isOver ? stands.after : stands.chase;

    if (!isOver || this._isNew) this._follow(velocity, seconds);
    aside.crossVectors(this._along, UP).normalize();
    place
      .copy(position)
      .addScaledVector(this._along, -behind)
      .addScaledVector(aside, beside)
      .addScaledVector(UP, up);
    place.y = Math.max(
      place.y,
      this._groundHeight(place.x, place.z) + LOWEST_METERS,
    );
    camera.position.subVectors(place, middle);
    target
      .subVectors(position, middle)
      .addScaledVector(this._along, isOver ? 0 : LOOKS_AHEAD_METERS);
    camera.up.copy(UP);
    camera.lookAt(target);

    const degrees = camera.aspect < 1 ? TALL_DEGREES : WIDE_DEGREES;

    if (camera.fov !== degrees) {
      camera.fov = degrees;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  /** @hot */
  protected _follow(velocity: Vector3, seconds: number): void {
    direction.copy(velocity).normalize();
    // Straight up or down there would be no side to turn to
    direction.y = Math.min(Math.max(direction.y, -0.95), 0.95);
    if (direction.x === 0 && direction.z === 0) direction.z = -1;
    if (this._isNew) this._along.copy(direction);
    else {
      this._along.lerp(direction, 1 - Math.exp(-seconds / FOLLOWS_SECONDS));
    }
    this._along.normalize();
    this._isNew = false;
  }
}
