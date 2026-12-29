import {
  Euler,
  Group,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Ray,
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
import { isSqueezed, pulse, triggerOf } from "./gamepad";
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
/** The lever that a hand is by, and how it is taken: by its own hand alone. */
const LEVER_WORDS = {
  left: { own: "Throttle: squeeze the grip", other: "Throttle: left hand" },
  right: { own: "Stick: squeeze the grip", other: "Stick: right hand" },
} as const satisfies Record<HandSide, { own: string; other: string }>;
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
  readonly finger = new Ray();
  readonly palm = new Vector3();
  isTracked = false;
  isSqueezed = false;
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
  /** What of a panel its trigger went down on */
  protected _taken: Item | null = null;
  /** Whether it is settled what its grip closed on */
  protected _isSettled = false;
  /** Whether that was not its own lever */
  protected _isSpent = false;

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
    return this.grip.isHolding || this._isSpent;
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
    glove.getWorldPosition(this.palm);
  }

  /**
   * Closes on what is under its finger or nearest to that, and lets go as it
   * opens. What it closed on it keeps to: it has no lever by the same squeeze.
   */
  grasp(): void {
    const { grip } = this;

    this.isSqueezed = isSqueezed(this.source, this.isSqueezed);
    if (!this.isSqueezed) {
      this._isSettled = false;
      this._isSpent = false;
      grip.letGo("grip");
    }
    // One that closed out of sight is settled once it is seen again
    if (grip.isHolding || this._isSettled || !this.isTracked) return;

    // What it has by its ray it keeps, whatever it comes by
    if (this._isTaking) grip.leave();
    else grip.seek(this);
    if (!this.isSqueezed) return;

    const isFree = this.item === null && !this._isTaking;

    this._isSettled = true;
    this._isSpent = !isFree || !grip.isForLever;
    if (isFree && grip.take("grip", this)) this._feelPress();
  }

  /** Finds what the hand is on, the headset's own panels first. */
  point(panels: readonly Panel[], seconds: number): void {
    this._isBusy = false;
    this._find(panels);
    if (this.item) this.grip.leave();

    const isAt = this._isAt;

    // Also by a switch: a grip takes what is under this finger, so it is to be seen
    this._glove.close("point", 0, seconds);
    if (isAt) {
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
    if (grip.isLost(this)) {
      grip.letGo();

      return;
    }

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
    // On a lever a trigger is that lever's, and does nothing before it is held
    if (this.grip.lever !== null && !this.item) return;

    this._isTaking = true;
    if (this.item) {
      this._taken = this.item;
      this.item.take?.(this.raycaster);

      return;
    }
    if (this.grip.isAt && this.grip.take("trigger", this)) {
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
    this._dropItem();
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
    this._dropItem();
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

  /** What was dragged stays where it is, also when the hand is lost. */
  protected _dropItem(): void {
    this._taken?.letGo?.();
    this._taken = null;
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
    this.finger.copy(ray);
    ray.origin.addScaledVector(ray.direction, -BEHIND_METERS);
  }

  /** Whether its fingers are at something to hold, and not before a button. */
  protected get _isAt(): boolean {
    const { grip, cockpit } = this;

    if (grip.lever !== null) return true;

    return grip.isAt && !cockpit.isBefore(this._meters, grip.meters);
  }

  /** What it is by, in words, and how to take it. */
  protected get _words(): string | null {
    const { lever, words } = this.grip;

    if (lever === null) return words;

    return LEVER_WORDS[lever][lever === this.side ? "own" : "other"];
  }

  /** Is by what it could take hold of: that is named, and there is no ray. */
  protected _beAt(): void {
    this._finger.lift();
    this.cockpit.leave();
    this._meters = null;
    this._signs.nameAt(this.worldToLocal(middle.copy(this.pinch)), this._words);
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
      if (meters === null) this._nameNearest();
    } else this._pointInScene();
  }

  /** What a grip would close on is named, also where the finger is at nothing. */
  protected _nameNearest(): void {
    const { words } = this.grip;

    if (words === null) this._signs.hideRay();
    else this._signs.nameAt(this.worldToLocal(middle.copy(this.pinch)), words);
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
      this.grip.lever ??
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
