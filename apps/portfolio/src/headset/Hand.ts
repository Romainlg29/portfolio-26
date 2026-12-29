import {
  Euler,
  Group,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import { buttonName } from "@/access/buttonName";
import { useOutlines } from "@/access/outlined";
import { OUTLINE_NAMES } from "@/access/outlineNames";
import type { Control } from "@/jet/cockpit/controls";
import type { BoardEntry } from "@/deck/board";
import { CockpitHand } from "./CockpitHand";
import { cockpitInReach } from "./cockpitInReach";
import { ControlGrip } from "./ControlGrip";
import { Fingertip } from "./Fingertip";
import { BUTTONS, isDown, pulse, triggerOf } from "./gamepad";
import { Glove } from "./Glove";
import { HandSigns } from "./HandSigns";
import { type Item, meetFirst, type Panel } from "./panel";
import type { SceneHand } from "./SceneHand";
import type { GrippingHand, HandSide } from "./SeatGrips";

/** How far a ray reaches. */
const REACH_METERS = 60;
/** In the seat nothing is farther off than this. */
const SEAT_METERS = 1.6;
/** A ray begins so far behind the finger's end, to find what it is in. */
const BEHIND_METERS = 0.05;
const TICK = { strength: 0.25, milliseconds: 12 } as const;
/** So near to a button or a screen, a hand that closes presses it. */
const SQUEEZED_METERS = 0.035;
const PRESS = { strength: 0.6, milliseconds: 20 } as const;

const nameOfOutline = (): string | null => {
  const { hovered } = useOutlines.getState();

  if (hovered === null) return null;

  return hovered === "button"
    ? buttonName()
    : (OUTLINE_NAMES.get(hovered) ?? null);
};

/** The ray begins in the hand, and what counts is how far the finger is. */
const fromFinger = (meters: number | null): number | null =>
  meters === null ? null : meters - BEHIND_METERS;

/**
 * How a hand lies on its lever: the stick stands, and the throttle is a bar.
 * The one's middle is a little behind the place that the model has for the hand.
 */
const LIES: Readonly<Record<HandSide, { turn: Quaternion; at: Vector3 }>> = {
  right: { turn: new Quaternion(), at: new Vector3(0.0085, 0, 0.0168) },
  left: {
    turn: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2),
    at: new Vector3(-0.0085, 0, 0.0088),
  },
};

const angles = new Euler();
const middle = new Vector3();
const inverse = new Quaternion();

/**
 * One hand of the wearer: its glove, the ray from its finger, the name of what
 * it is on, and what its trigger, its finger itself, or a bare hand's fingertips
 * together, does there.
 */
export class Hand extends Group implements GrippingHand {
  readonly side: HandSide;
  readonly raycaster = new Raycaster(undefined, undefined, 0, REACH_METERS);
  readonly cockpit = new CockpitHand();
  /** The switch, or knob, that it is at or has */
  readonly grip = new ControlGrip();
  /** The hand to the scene's own things, where it has any to press */
  readonly scene: SceneHand | null;
  /** In the seat's frame */
  readonly place = new Vector3();
  readonly attitude = new Quaternion();
  twistRadians = 0;
  /** In the world: where its finger and its thumb meet, and how it is turned */
  readonly pinch = new Vector3();
  readonly turn = new Quaternion();
  isTracked = false;
  source: XRInputSource | null = null;
  /** What of the headset's own panels it is on */
  item: Item | null = null;
  protected readonly _glove: Glove;
  protected readonly _signs = new HandSigns();
  protected readonly _finger = new Fingertip();
  /** What the scene called what it is on, as it came to it */
  protected _outline: string | null = null;
  /** What it was on in the frame before */
  protected _key: unknown = null;
  /** How far the finger's end is from what it is on: in it, less than nothing. */
  protected _meters: number | null = null;
  protected _isBusy = false;
  /** Whether it has the stick, or the throttle: its card is for those. */
  protected _hasLever = false;
  protected _isTaking = false;
  protected _isSqueezed = false;
  /** Whether it closed on what is only pressed */
  protected _hasSqueezed = false;

  constructor(side: HandSide, scene: SceneHand | null) {
    super();
    this.side = side;
    this.scene = scene;
    this._glove = new Glove(side);
    this.visible = false;
    this.add(this._glove, this._signs);
  }

  /** Whether it does something else than to point. */
  get isBusy(): boolean {
    return this._isBusy;
  }

  /** Whether it closed on something, and has no lever until it opens. */
  get isTaken(): boolean {
    return this.grip.isHolding || this._hasSqueezed;
  }

  /** What it is on, or has, for the cockpit to light. */
  get control(): Control | null {
    return this.grip.control ?? this.cockpit.found?.control ?? null;
  }

  /**
   * Is where the hand is, or is gone.
   * @param ray Where it points
   * @param grip Where it is held, if that is known
   * @param seat How the room is turned in the seat
   */
  aim(
    ray: XRPose | null | undefined,
    grip: XRPose | null | undefined,
    seat: Quaternion,
  ): void {
    this.visible = Boolean(ray);
    this.isTracked = Boolean(ray && grip);
    this._hasLever = false;
    if (!ray) {
      this.rest();

      return;
    }

    const { position } = (grip ?? ray).transform;
    const { x, y, z, w: real } = ray.transform.orientation;
    const { _glove: glove } = this;

    glove.position.set(position.x, position.y, position.z);
    glove.quaternion.set(x, y, z, real);
    this.twistRadians = angles.setFromQuaternion(glove.quaternion, "YXZ").z;
    this.place.copy(glove.position).applyQuaternion(seat);
    this.attitude.copy(glove.quaternion).premultiply(seat);
    this._aimRay();
    this.pinch
      .copy(glove.pinch)
      .applyQuaternion(glove.quaternion)
      .add(glove.position)
      .applyMatrix4(this.matrixWorld);
    this.getWorldQuaternion(this.turn).multiply(glove.quaternion);
  }

  /**
   * Closes on the switch that it is at, before a lever can have it, and lets go
   * of that as it opens.
   */
  grasp(): void {
    const { grip, _isSqueezed: wasSqueezed } = this;
    const isSqueezed = this.isTracked && isDown(this.source, BUTTONS.grip);

    this._isSqueezed = isSqueezed;
    if (!isSqueezed) {
      this._hasSqueezed = false;
      grip.letGo("grip");
    }
    if (grip.isHolding || (isSqueezed && wasSqueezed)) return;

    // What it has by its ray it keeps, whatever it comes by
    if (this._isTaking) {
      grip.leave();

      return;
    }

    grip.seek(this.side, this, this._glove.getWorldPosition(middle));
    if (!isSqueezed || this.item) return;
    if (grip.take("grip", this)) this._feelPress();
    else if (this._isAtFlat) {
      this._hasSqueezed = true;
      this._feelPress();
      this.cockpit.touch(this);
    }
  }

  /** Finds what the hand is on, the headset's own panels first. */
  point(panels: readonly Panel[], seconds: number): void {
    this._isBusy = false;
    this._find(panels);
    if (this.item) this.grip.leave();
    this._glove.close(this.grip.control ? "reach" : "point", 0, seconds);
    if (this.grip.control) {
      this._beAt();

      return;
    }
    if (this._finger.follow(this._meters)) this._touch();
    else if (this._finger.hasLeft) this._lift();
    this._feel();
  }

  /** Draws the ray that far, and names nothing. */
  reachTo(meters: number): void {
    this.leave();
    this._isBusy = true;
    this._show(meters - BEHIND_METERS, null);
  }

  /** Moves the switch that it has, and is seen to hold it. */
  work(seconds: number): void {
    const { grip, _glove: glove } = this;
    const isHandle = grip.control?.kind === "handle";

    this._isBusy = true;
    if (grip.follow(this)) this._feelPress();

    this.worldToLocal(grip.placeOf(glove.position));
    this._signs.nameAt(glove.position, grip.words);
    if (!isHandle) {
      glove.position.sub(
        middle.copy(glove.pinch).applyQuaternion(glove.quaternion),
      );
    }
    glove.close(isHandle ? "hold" : "pinch", 0, seconds);
  }

  /** Closes round a lever, wherever the hand itself is. */
  hold(lever: Object3D, seconds: number): void {
    const { _glove: glove } = this;

    const { turn, at } = LIES[this.side];

    if (!this._isBusy) this.leave();
    this._isBusy = true;
    this._hasLever = true;
    this._signs.hideRay();
    lever.updateWorldMatrix(true, false);
    this.worldToLocal(glove.position.setFromMatrixPosition(lever.matrixWorld));
    glove.quaternion
      .setFromRotationMatrix(lever.matrixWorld)
      .premultiply(this.getWorldQuaternion(inverse).invert())
      .multiply(turn);
    glove.position.add(middle.copy(at).applyQuaternion(glove.quaternion));
    glove.close("hold", triggerOf(this.source), seconds);
  }

  /** Does nothing, and is on nothing. */
  rest(): void {
    this.leave();
    this._isBusy = true;
    this._signs.hideRay();
  }

  /** What the buttons do, for the card. */
  hint(rows: readonly BoardEntry[]): void {
    this._signs.hint(rows);
  }

  take(): void {
    if (this._isBusy || this._finger.isDown) return;

    this._isTaking = true;
    if (this.item) return;
    if (this.grip.take("trigger", this)) {
      this._feelPress();

      return;
    }
    if (cockpitInReach()) this.cockpit.take(this);
    else this.scene?.take();
  }

  press(): void {
    if (!this._isTaking) return;
    if (this.item) this.item.press();
    else if (!cockpitInReach()) this.scene?.letGo(true);
  }

  letGo(): void {
    if (!this._isTaking) return;

    this._isTaking = false;
    this.grip.letGo("trigger");
    this.cockpit.letGo();
    if (!cockpitInReach()) this.scene?.letGo(false);
  }

  /** Is on nothing any more. */
  leave(): void {
    if (this.scene?.object) this.scene.leave();
    this.cockpit.leave();
    this.grip.leave();
    this._finger.lift();
    this._isTaking = false;
    this.item = null;
    this._outline = null;
    this._key = null;
  }

  /** Turns what is read to the eyes, and keeps it as large at any distance. */
  faceTo(camera: PerspectiveCamera): void {
    this._signs.faceTo(camera, this._glove.position, this._hasLever);
  }

  override dispose(): void {
    this.cockpit.leave();
    this.grip.leave();
    this._glove.dispose();
    this._signs.dispose();
  }

  protected _aimRay(): void {
    const { _glove: glove, _signs: signs } = this;
    const { ray } = this.raycaster;

    signs.aim(glove);
    ray.origin.copy(signs.start).applyMatrix4(this.matrixWorld);
    ray.direction
      .set(0, 0, -1)
      .applyQuaternion(glove.quaternion)
      .transformDirection(this.matrixWorld);
    ray.origin.addScaledVector(ray.direction, -BEHIND_METERS);
  }

  /** Whether its finger is about at a button, or at a screen. */
  protected get _isAtFlat(): boolean {
    return (
      cockpitInReach() !== null &&
      this._meters !== null &&
      this._meters < SQUEEZED_METERS
    );
  }

  /** Is by a switch that it could take: it is named, and there is no ray. */
  protected _beAt(): void {
    this._finger.lift();
    this.cockpit.leave();
    this._meters = null;
    this._signs.nameAt(
      this.worldToLocal(middle.copy(this.pinch)),
      this.grip.words,
    );
    this._feel();
  }

  protected _feelPress(): void {
    pulse(this.source, PRESS.strength, PRESS.milliseconds);
  }

  protected _find(panels: readonly Panel[]): void {
    const { raycaster } = this;
    const met = meetFirst(raycaster, panels);

    this.item = met?.item ?? null;
    if (met) {
      if (this.scene?.object) this.scene.leave();
      this.cockpit.leave();
      this._show(met.distance - BEHIND_METERS, met.item.name);
    } else if (cockpitInReach()) {
      raycaster.far = SEAT_METERS;

      const meters = this.cockpit.reach(this);

      raycaster.far = REACH_METERS;
      this._show(fromFinger(meters), this.cockpit.words);
      // Nothing is in the way of the eyes until there is something to press
      if (meters === null) this._signs.hideRay();
    } else this._pointInScene();
  }

  /** What is outlined is known by one name: it is this hand's if it changed it. */
  protected _pointInScene(): void {
    const { scene } = this;

    if (!scene) {
      this._show(null, null);
      this._signs.hideRay();

      return;
    }

    const before = nameOfOutline();
    const { object } = scene;
    const meters = scene.reach(this.raycaster);
    const after = nameOfOutline();

    if (after !== before) this._outline = after;
    else if (scene.object !== object) this._outline = null;
    this._show(fromFinger(meters), this._outline);
  }

  /** A finger that comes to a thing takes it, and what is no slider is pressed. */
  protected _touch(): void {
    this._feelPress();
    if (this.item) this.item.press();
    else if (cockpitInReach()) this.cockpit.touch(this);
    else {
      this.scene?.take();
      if (this.scene?.isHolding === false) this.scene.letGo(true);
    }
  }

  protected _lift(): void {
    this.cockpit.letGo();
    if (this.scene?.isHolding === true) this.scene.letGo(false);
  }

  /** A tick as it comes to something else. */
  protected _feel(): void {
    const key =
      this.item ??
      this.grip.control?.id ??
      (cockpitInReach() ? this.cockpit.key : this._outline);

    if (key !== null && key !== this._key) {
      pulse(this.source, TICK.strength, TICK.milliseconds);
    }
    this._key = key;
  }

  protected _show(meters: number | null, name: string | null): void {
    this._meters = meters;
    this._signs.reach(meters, name);
  }
}
