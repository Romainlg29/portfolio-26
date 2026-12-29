import {
  Euler,
  MathUtils,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import type { Demand } from "../input/PilotInput";

/** As far as a neck and a harness go. */
const MOST_YAW = MathUtils.degToRad(150);
const MOST_UP = MathUtils.degToRad(80);
/** Down to the lap: the consoles beside the seat are right under the eyes. */
const MOST_DOWN = MathUtils.degToRad(80);
/** The other jet is followed no lower: the pilot would only see the floor. */
const MOST_DOWN_TO_FOE = MathUtils.degToRad(50);
/** How soon the head is where it is meant to be. */
const FOLLOWS_SECONDS = 0.09;
/** The seat is behind it: turned this far, a pilot leans to see past it. */
const LEAN_METERS = 0.12;
const RADIANS_A_PIXEL = 0.004;
/** How near the eyes bring what is far, while they are asked to. */
const ZOOMED_IN = 2.5;

const toFoe = new Vector3();
const inverse = new Quaternion();

/** What the pilot reads: the way to it, and how near it has to be. */
export type Reading = {
  yawRadians: number;
  pitchRadians: number;
  zoom: number;
};

/** A head that is followed as it is, by a headset. */
export type WornHead = {
  /** In the cockpit */
  readonly attitude: Quaternion;
  /**
   * Puts the camera where the eyes are.
   * @param seat Where the pilot's head rests, in the world
   * @hot
   */
  place: (
    camera: PerspectiveCamera,
    seat: Vector3,
    jetAttitude: Quaternion,
  ) => void;
};

/** Where the pilot looks: ahead, aside with a stick or a drag, or at the foe. */
export class HeadLook {
  /** In the cockpit */
  readonly attitude = new Quaternion();
  isOnFoe = false;
  /** How much nearer things look than they are, for the eyes to go to */
  zoom = 1;
  /** The visitor's own head, while they wear a headset */
  worn: WornHead | null = null;
  /** Held before the eyes while there is something to be read, or null */
  reading: Reading | null = null;
  /** No hand turns it: the pilot looks at something else than what is ahead */
  isHeld = false;
  /** How far under where the head points the helmet takes a lock */
  aimDownRadians = 0;

  protected _isZooming = false;
  protected readonly _angles = new Euler(0, 0, 0, "YXZ");
  protected _draggedYaw = 0;
  protected _draggedPitch = 0;
  /** Where it was turned to before it leant in, to go back there */
  protected readonly _before = { yaw: 0, pitch: 0 };

  /** The nearer of what a finger leant in to, and what the eyes go to. */
  get closeness(): number {
    if (this.reading) return this.reading.zoom;

    return this._isZooming ? Math.max(this.zoom, ZOOMED_IN) : this.zoom;
  }

  /** How far the head leans to the side it looks to, metres. */
  get leanMeters(): number {
    return (-this._angles.y / MOST_YAW) * LEAN_METERS;
  }

  /** Turns to something in sight, and leans in to it. */
  leanInTo({
    rightRadians,
    upRadians,
    zoom,
  }: {
    rightRadians: number;
    upRadians: number;
    zoom: number;
  }): void {
    this._before.yaw = this._draggedYaw;
    this._before.pitch = this._draggedPitch;
    this.drag(-rightRadians / RADIANS_A_PIXEL, -upRadians / RADIANS_A_PIXEL);
    this.zoom = zoom;
  }

  /** Sits back, and looks where it did before it leant in. */
  leanOut(): void {
    if (this.zoom === 1) return;

    this.zoom = 1;
    this._draggedYaw = this._before.yaw;
    this._draggedPitch = this._before.pitch;
  }

  reset(): void {
    this.zoom = 1;
    this._isZooming = false;
    this._draggedYaw = 0;
    this._draggedPitch = 0;
    this.isOnFoe = false;
    this._angles.set(0, 0, 0);
  }

  /** Turns the head by a drag, in pixels: down looks down. */
  drag(right: number, down: number): void {
    if (this.isHeld) return;

    this.isOnFoe = false;
    this._draggedYaw = MathUtils.clamp(
      this._draggedYaw + right * RADIANS_A_PIXEL,
      -MOST_YAW,
      MOST_YAW,
    );
    this._draggedPitch = MathUtils.clamp(
      this._draggedPitch - down * RADIANS_A_PIXEL,
      -MOST_DOWN,
      MOST_UP,
    );
  }

  /** Looks ahead again. */
  center(): void {
    this.zoom = 1;
    this._draggedYaw = 0;
    this._draggedPitch = 0;
  }

  /**
   * @param foe From the eye to the other jet in the world, if it is seen
   * @hot
   */
  turn(
    { lookRight, lookUp, isZooming }: Readonly<Demand>,
    jetAttitude: Quaternion,
    foe: Vector3 | null,
    seconds: number,
  ): void {
    // A headset shows the world as large as it is
    this._isZooming = isZooming && !this.worn && !this.isHeld;
    if (this.worn) {
      this.attitude.copy(this.worn.attitude);

      return;
    }

    const asked = this.isHeld ? 0 : 1;
    let yaw = this._draggedYaw - lookRight * asked * MOST_YAW;
    let pitch = this._draggedPitch + lookUp * asked * MOST_UP;

    if (this.reading) {
      yaw = this.reading.yawRadians;
      pitch = this.reading.pitchRadians;
    } else if (this.isOnFoe && foe) {
      toFoe.copy(foe).applyQuaternion(inverse.copy(jetAttitude).invert());
      yaw = Math.atan2(-toFoe.x, -toFoe.z);
      pitch = Math.max(
        Math.atan2(toFoe.y, Math.sqrt(toFoe.x * toFoe.x + toFoe.z * toFoe.z)),
        -MOST_DOWN_TO_FOE,
      );
    }

    const share = 1 - Math.exp(-seconds / FOLLOWS_SECONDS);

    this._angles.y +=
      (MathUtils.clamp(yaw, -MOST_YAW, MOST_YAW) - this._angles.y) * share;
    this._angles.x +=
      (MathUtils.clamp(pitch, -MOST_DOWN, MOST_UP) - this._angles.x) * share;
    this.attitude.setFromEuler(this._angles);
  }
}
