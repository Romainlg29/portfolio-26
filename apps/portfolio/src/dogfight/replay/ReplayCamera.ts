import { type PerspectiveCamera, Vector3 } from "three";
import type { GroundHeight } from "../combat/wreckOf";
import type { ShownJet } from "../combat/ShownFight";

/** Of the picture's height, on a wide screen and on an upright one. */
const WIDE_DEGREES = 40;
const TALL_DEGREES = 62;
/** Behind whoever shoots, and then beside whoever is shot at. */
const TURNS_TO_VICTIM_SECONDS = -2.4;
const CHASE = { along: -36, aside: 7, up: 13 };
/** Then it looks this far ahead of whoever shoots: both are in the picture. */
const LOOKS_AHEAD_METERS = 60;
const FLANK = { along: 40, aside: 26, up: 9 };
/** Then it falls back, for all the pieces to be in the picture. */
const FALLS_BACK_A_SECOND = 0.22;
/** How soon it follows a turn of the fight. */
const FOLLOWS_SECONDS = 0.35;
/** Over the sea or a hill, for who flies into it. */
const LOWEST_METERS = 7;
/** Closer to the ground than this it looks down more, so that no hill is between. */
const LOOKS_DOWN_UNDER_METERS = 45;

const UP = new Vector3(0, 1, 0);
const direction = new Vector3();
const aside = new Vector3();
const place = new Vector3();
const target = new Vector3();

/** What there is to film. */
export type Filmed = {
  /** The middle of the world */
  readonly own: ShownJet;
  readonly victim: ShownJet;
  readonly shooter: ShownJet;
  /** Negative before the end. No end to look at: `-Infinity` */
  readonly secondsFromEnd: number;
  /** Only this one is followed, the way that it flies, if there is one */
  readonly chased?: ShownJet | null;
};

/** Watches a replay from outside, as a third jet would. */
export class ReplayCamera {
  /** From the one who shoots to the other, without the jolts */
  protected readonly _along = new Vector3();
  protected readonly _groundHeight: GroundHeight;
  protected _isNew = true;

  /** @param groundHeight Metres over the sea, at x and z */
  constructor(groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
  }

  /** Cuts to the start of the next showing. */
  cut(): void {
    this._isNew = true;
  }

  /**
   * Has the middle of what is seen beside what is written over the picture.
   * @param right Pixels to the right of the middle, and further down
   */
  makeRoom(camera: PerspectiveCamera, right: number, down: number): void {
    camera.fov = innerWidth < innerHeight ? TALL_DEGREES : WIDE_DEGREES;
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      -right,
      -down,
      innerWidth,
      innerHeight,
    );
  }

  /** Gives the camera back as it was. */
  leave(camera: PerspectiveCamera): void {
    camera.clearViewOffset();
  }

  /** @hot */
  place(camera: PerspectiveCamera, filmed: Filmed, seconds: number): void {
    const { victim, shooter, own, secondsFromEnd, chased } = filmed;
    const isChasing =
      Boolean(chased) ||
      (shooter.isSeen && secondsFromEnd < TURNS_TO_VICTIM_SECONDS);
    const { along, aside: beside, up } = isChasing ? CHASE : FLANK;
    const { position } = chased ?? (isChasing ? shooter : victim);

    const further = 1 + Math.max(secondsFromEnd, 0) * FALLS_BACK_A_SECOND;

    this._follow(filmed, seconds);
    aside.crossVectors(this._along, UP).normalize();
    place
      .copy(position)
      .addScaledVector(this._along, along * further)
      .addScaledVector(aside, beside * further)
      .addScaledVector(UP, up * further + this._riseOverHills(position));
    place.y = Math.max(
      place.y,
      this._groundHeight(place.x, place.z) + LOWEST_METERS,
    );

    // The visitor's jet is the middle of the world
    camera.position.subVectors(place, own.position);
    camera.up.copy(UP);
    target.subVectors(position, own.position);
    if (isChasing) target.addScaledVector(this._along, LOOKS_AHEAD_METERS);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  /** @hot */
  protected _riseOverHills({ x, y, z }: Vector3): number {
    return Math.max(LOOKS_DOWN_UNDER_METERS - y + this._groundHeight(x, z), 0);
  }

  /** @hot */
  protected _follow(
    { victim, shooter, secondsFromEnd, chased }: Filmed,
    seconds: number,
  ): void {
    // Once one is gone there is nothing left to turn to
    if (secondsFromEnd >= 0 && !this._isNew) return;

    if (chased) direction.copy(chased.velocity);
    else if (shooter.isSeen) {
      direction.subVectors(victim.position, shooter.position);
    } else {
      direction.copy(victim.velocity);
    }
    direction.normalize();
    // Straight up there would be no side to stand on
    direction.y = Math.min(Math.max(direction.y, -0.8), 0.8);
    if (direction.x === 0 && direction.z === 0) direction.z = -1;

    if (this._isNew) this._along.copy(direction);
    else {
      this._along.lerp(direction, 1 - Math.exp(-seconds / FOLLOWS_SECONDS));
    }
    this._along.normalize();
    this._isNew = false;
  }
}
