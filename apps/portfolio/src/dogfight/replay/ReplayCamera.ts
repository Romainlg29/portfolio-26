import { type PerspectiveCamera, Vector3 } from "three";
import type { Frame } from "../clips/clipPicture";
import type { GroundHeight } from "../combat/wreckOf";
import type { ShownFight, ShownJet } from "../combat/ShownFight";
import { type ChasedMissile, MissileCamera } from "../scene/MissileCamera";
import { AboveRig } from "./cameras/AboveRig";
import { FlybyRig } from "./cameras/FlybyRig";
import { FreeRig } from "./cameras/FreeRig";
import { MountedRig, NOSE, TAIL } from "./cameras/MountedRig";
import type { Rig } from "./cameras/Rig";
import type { Orbit } from "./Orbit";
import type { Angle } from "./useFlightReplay";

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
/** How soon a hand that takes the camera has what it is on in the middle. */
const CENTERS_SECONDS = 0.2;

const UP = new Vector3(0, 1, 0);
const direction = new Vector3();
const aside = new Vector3();
const place = new Vector3();
const target = new Vector3();

/** What a camera can be on: a jet, or a missile. */
export type Subject = Pick<ShownJet, "position" | "velocity" | "isSeen"> & {
  /** Beside a jet's, for the camera to be as much nearer */
  readonly size?: number;
  /** Of a missile only its way is known */
  readonly attitude?: ShownJet["attitude"];
};

/** The angles that have a camera of their own. */
export type RigAngle = Exclude<Angle, "chase" | "cinematic" | "orbit">;

/** What there is to film for one of those. */
export type Staged = ShownFight & {
  readonly rigAngle: RigAngle | null;
  readonly subject: Subject;
};

/** What there is to film. */
export type Filmed = {
  /** The middle of the world */
  readonly own: Pick<Subject, "position">;
  readonly victim: Subject;
  readonly shooter: Subject;
  /** Negative before the end. No end to look at: `-Infinity` */
  readonly secondsFromEnd: number;
  /** Only this one is followed, the way that it flies, if there is one */
  readonly chased?: Subject | null;
  /** A missile that is followed the way that it flies, in place of all these */
  readonly chasedMissile?: ChasedMissile | null;
  /** The way that it looks stays as it is: what it followed is gone */
  readonly isHeld?: boolean;
  /** The visitor's hand, and whether it has the camera */
  readonly orbit?: Orbit;
  readonly isOrbiting?: boolean;
  /** For a camera of its own, in place of all the others */
  readonly staged?: Staged | null;
  /** How much nearer the lens brings all */
  readonly lens?: number;
};

const degreesOf = (aspect: number): number =>
  aspect < 1 ? TALL_DEGREES : WIDE_DEGREES;

/** Watches a replay from outside, as a third jet would. */
export class ReplayCamera {
  /** From the one who shoots to the other, without the jolts */
  protected readonly _along = new Vector3();
  /** From what it is on to what it looks at */
  protected readonly _ahead = new Vector3();
  protected readonly _groundHeight: GroundHeight;
  protected readonly _missileCamera: MissileCamera;
  protected readonly _mounted = {
    tail: new MountedRig(TAIL),
    nose: new MountedRig(NOSE),
  };
  protected readonly _above = new AboveRig();
  protected readonly _free: FreeRig;
  protected readonly _rigs: Readonly<Record<RigAngle, Rig>>;
  protected _isNew = true;

  /** @param groundHeight Metres over the sea, at x and z */
  constructor(groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
    this._missileCamera = new MissileCamera(groundHeight);
    this._free = new FreeRig(groundHeight);
    this._rigs = {
      ...this._mounted,
      flyby: new FlybyRig(groundHeight),
      above: this._above,
      free: this._free,
    };
  }

  /** Flies the free camera, each way from -1 to 1. */
  get flown(): Pick<FreeRig, "fly"> {
    return this._free;
  }

  /**
   * Turns one that a hand does not have go round what it films.
   * @returns Whether it is one of those
   */
  turn(angle: Angle, rightPixels: number, downPixels: number): boolean {
    const rig = this._handled(angle);

    rig?.turn(rightPixels, downPixels);

    return rig !== null;
  }

  /** @returns Whether it is one that has a zoom of its own */
  zoom(angle: Angle, times: number): boolean {
    const rig = angle === "above" ? this._above : this._handled(angle);

    rig?.zoom(times);

    return rig !== null;
  }

  /** Cuts to the start of the next showing. */
  cut(): void {
    this._isNew = true;
    this._missileCamera.cut();
    for (const rig of Object.values(this._rigs)) rig.cut();
  }

  /**
   * Has the middle of what is seen beside what is written over the picture.
   * @param right Pixels to the right of the middle, and further down
   */
  makeRoom(camera: PerspectiveCamera, right: number, down: number): void {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = degreesOf(innerWidth / innerHeight);
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      -right,
      -down,
      innerWidth,
      innerHeight,
    );
  }

  /**
   * Has a part of the window show what is filmed, as if it were all of it. Round it
   * the picture goes on.
   */
  frame(camera: PerspectiveCamera, { width, height, left, top }: Frame): void {
    // The camera of a missile has a lens of its own, which is to stay
    if (camera.aspect !== width / height) {
      camera.aspect = width / height;
      camera.fov = degreesOf(camera.aspect);
    }
    camera.setViewOffset(width, height, -left, -top, innerWidth, innerHeight);
  }

  /** Gives the camera back as it was. */
  leave(camera: PerspectiveCamera): void {
    camera.zoom = 1;
    camera.aspect = innerWidth / innerHeight;
    camera.clearViewOffset();
  }

  /**
   * @param seconds What went by in the replay
   * @param handSeconds What went by for the visitor, whose hand does not wait with it
   * @hot
   */
  place(
    camera: PerspectiveCamera,
    filmed: Filmed,
    seconds: number,
    handSeconds = seconds,
  ): void {
    const { own, orbit, isOrbiting = false, chasedMissile } = filmed;
    const isChasing = this._isChasing(filmed);
    const subject =
      filmed.chased ?? (isChasing ? filmed.shooter : filmed.victim);

    this._focus(camera, filmed.lens ?? 1);
    this._follow(filmed, seconds);
    if (this._placeRig(camera, filmed, seconds, handSeconds)) return;
    if (orbit && isOrbiting) {
      this._goRound(subject, orbit, handSeconds);
    } else if (chasedMissile) {
      this._missileCamera.place(camera, chasedMissile, own.position, seconds);
      orbit?.takeFrom(this._handOver(camera, subject, own.position));

      return;
    } else {
      this._fly(subject, isChasing, Math.max(filmed.secondsFromEnd, 0));
      this._open(camera);
    }
    place.y = Math.max(
      place.y,
      this._groundHeight(place.x, place.z) + LOWEST_METERS,
    );

    // The visitor's jet is the middle of the world
    camera.position.subVectors(place, own.position);
    camera.up.copy(UP);
    target.subVectors(subject.position, own.position).add(this._ahead);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (!isOrbiting) {
      orbit?.takeFrom(this._handOver(camera, subject, own.position));
    }
  }

  /**
   * Films by a camera of its own, where the angle has one.
   * @hot
   */
  protected _placeRig(
    camera: PerspectiveCamera,
    { staged, orbit, own }: Filmed,
    seconds: number,
    handSeconds: number,
  ): boolean {
    const angle = staged?.rigAngle ?? null;

    if (!staged || angle === null) return false;

    this._rigs[angle].place(camera, staged, seconds, handSeconds);
    camera.updateMatrixWorld();
    orbit?.takeFrom(this._handOver(camera, staged.subject, own.position));

    return true;
  }

  /** The camera whose head a hand turns, if this one has a head. */
  protected _handled(angle: Angle): MountedRig | FreeRig | null {
    if (angle === "tail" || angle === "nose") return this._mounted[angle];

    return angle === "free" ? this._free : null;
  }

  /** @hot */
  protected _focus(camera: PerspectiveCamera, lens: number): void {
    if (camera.zoom === lens) return;

    camera.zoom = lens;
    camera.updateProjectionMatrix();
  }

  protected _isChasing({ chased, shooter, secondsFromEnd }: Filmed): boolean {
    return (
      Boolean(chased) ||
      (shooter.isSeen && secondsFromEnd < TURNS_TO_VICTIM_SECONDS)
    );
  }

  /**
   * Sees as wide as ever, after a missile that was followed with a wider view.
   * @hot
   */
  protected _open(camera: PerspectiveCamera): void {
    const degrees = degreesOf(camera.aspect);

    if (camera.fov === degrees) return;

    camera.fov = degrees;
    camera.updateProjectionMatrix();
  }

  /** @hot */
  protected _goRound(
    { position, size = 1 }: Subject,
    orbit: Orbit,
    seconds: number,
  ): void {
    orbit.advance(seconds);
    orbit.writeOffset(place);
    place.multiplyScalar(size).add(position);
    this._ahead.multiplyScalar(Math.exp(-seconds / CENTERS_SECONDS));
  }

  /**
   * Keeps where the camera looks, for a hand to take it without a jolt.
   * @returns Where it is from what it is on, as far as from a jet
   * @hot
   */
  protected _handOver(
    camera: PerspectiveCamera,
    { position, size = 1 }: Subject,
    middle: Vector3,
  ): Vector3 {
    place.copy(camera.position).add(middle).sub(position);
    camera.getWorldDirection(this._ahead);
    this._ahead.multiplyScalar(place.length()).add(place);

    return place.divideScalar(size);
  }

  /**
   * Flies along by itself, behind what it is on or beside it.
   * @param secondsAfter The end: it falls back since then
   * @hot
   */
  protected _fly(
    { position, size = 1 }: Subject,
    isChasing: boolean,
    secondsAfter: number,
  ): void {
    const { along, aside: beside, up } = isChasing ? CHASE : FLANK;
    const scale = size * (1 + secondsAfter * FALLS_BACK_A_SECOND);

    aside.crossVectors(this._along, UP).normalize();
    place
      .copy(position)
      .addScaledVector(this._along, along * scale)
      .addScaledVector(aside, beside * scale)
      .addScaledVector(UP, up * scale + this._riseOverHills(position));
    this._ahead
      .copy(this._along)
      .multiplyScalar(isChasing ? LOOKS_AHEAD_METERS * size : 0);
  }

  /** @hot */
  protected _riseOverHills({ x, y, z }: Vector3): number {
    return Math.max(LOOKS_DOWN_UNDER_METERS - y + this._groundHeight(x, z), 0);
  }

  /** @hot */
  protected _follow(
    { victim, shooter, secondsFromEnd, chased, isHeld = false }: Filmed,
    seconds: number,
  ): void {
    // Once one is gone there is nothing left to turn to
    if ((isHeld || secondsFromEnd >= 0) && !this._isNew) return;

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
