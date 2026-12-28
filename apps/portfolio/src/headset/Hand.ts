import {
  BoxGeometry,
  Euler,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import { buttonName } from "@/access/buttonName";
import { useOutlines } from "@/access/outlined";
import { OUTLINE_NAMES } from "@/access/outlineNames";
import type { BoardEntry } from "@/deck/board";
import { ORDER, OVER_ALL } from "@/dogfight/vr/overlay";
import { CockpitHand } from "./CockpitHand";
import { cockpitInReach } from "./cockpitInReach";
import { Fingertip } from "./Fingertip";
import { pulse, triggerOf } from "./gamepad";
import { Glove } from "./Glove";
import { HintCard } from "./HintCard";
import { type Item, meetFirst, type Panel } from "./panel";
import { Plate } from "./Plate";
import type { SceneHand } from "./SceneHand";
import type { GrippingHand, HandSide } from "./SeatGrips";

/** How far a ray is drawn that meets nothing, and how far one reaches. */
const RAY_METERS = 1.2;
const REACH_METERS = 60;
/** In the seat nothing is farther off than this. */
const SEAT_METERS = 1.6;
const THICKNESS_METERS = 0.0025;
/** A ray begins so far behind the finger's end, to find what it is in. */
const BEHIND_METERS = 0.05;
/** How high the name's plate is, a metre away, and how far over the ray. */
const NAME_METERS = 0.032;
const NAME_RAISED = 0.05;
/** The card stands over the hand, and is there while the hand is looked at. */
const CARD_RAISED_METERS = 0.09;
const LOOKED_AT = { from: Math.cos(0.3), until: Math.cos(0.45) } as const;
const TICK = { strength: 0.25, milliseconds: 12 } as const;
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

/** How a hand lies on its lever: the stick stands, and the throttle is a bar. */
const LIES: Readonly<Record<HandSide, Quaternion>> = {
  right: new Quaternion(),
  left: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2),
};

const angles = new Euler();
const towards = new Vector3();
const looking = new Vector3();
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
  /** The hand to the scene's own things, where it has any to press */
  readonly scene: SceneHand | null;
  /** In the seat's frame */
  readonly place = new Vector3();
  readonly attitude = new Quaternion();
  twistRadians = 0;
  isTracked = false;
  source: XRInputSource | null = null;
  /** What of the headset's own panels it is on */
  item: Item | null = null;
  protected readonly _glove: Glove;
  protected readonly _card = new HintCard();
  protected readonly _name = new Plate(NAME_METERS);
  protected readonly _ray = new Mesh(
    new BoxGeometry(1, 1, 1).translate(0, 0, -0.5),
    new MeshBasicMaterial({ ...OVER_ALL, opacity: 0.7 }),
  );
  protected readonly _finger = new Fingertip();
  /** What the scene called what it is on, as it came to it */
  protected _outline: string | null = null;
  /** What it was on in the frame before */
  protected _key: unknown = null;
  /** How far the finger's end is from what it is on: in it, less than nothing. */
  protected _meters: number | null = null;
  protected _isBusy = false;
  protected _isTaking = false;

  constructor(side: HandSide, scene: SceneHand | null) {
    super();
    this.side = side;
    this.scene = scene;
    this._glove = new Glove(side);
    this._ray.renderOrder = ORDER.ray;
    this._ray.frustumCulled = false;
    this.visible = false;
    this.add(this._glove, this._ray, this._name, this._card);
  }

  /** Whether it does something else than to point. */
  get isBusy(): boolean {
    return this._isBusy;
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
    this._name.visible = false;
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
  }

  /** Finds what the hand is on, the headset's own panels first. */
  point(panels: readonly Panel[], seconds: number): void {
    this._isBusy = false;
    this._glove.close("point", 0, seconds);
    this._find(panels);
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

  /** Closes round a lever, wherever the hand itself is. */
  hold(lever: Object3D, seconds: number): void {
    const { _glove: glove } = this;

    if (!this._isBusy) this.leave();
    this._isBusy = true;
    this._ray.visible = false;
    lever.updateWorldMatrix(true, false);
    this.worldToLocal(glove.position.setFromMatrixPosition(lever.matrixWorld));
    glove.quaternion
      .setFromRotationMatrix(lever.matrixWorld)
      .premultiply(this.getWorldQuaternion(inverse).invert())
      .multiply(LIES[this.side]);
    glove.close("hold", triggerOf(this.source), seconds);
  }

  /** Does nothing, and is on nothing. */
  rest(): void {
    this.leave();
    this._isBusy = true;
    this._ray.visible = false;
  }

  /** What the buttons do, for the card. */
  hint(rows: readonly BoardEntry[]): void {
    this._card.say(rows);
  }

  take(): void {
    if (this._isBusy || this._finger.isDown) return;

    this._isTaking = true;
    if (this.item) return;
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
    this.cockpit.letGo();
    if (!cockpitInReach()) this.scene?.letGo(false);
  }

  /** Is on nothing any more. */
  leave(): void {
    if (this.scene?.object) this.scene.leave();
    this.cockpit.leave();
    this._finger.lift();
    this._isTaking = false;
    this.item = null;
    this._outline = null;
    this._key = null;
  }

  /** Turns what is read to the eyes, and keeps it as large at any distance. */
  faceTo(camera: PerspectiveCamera): void {
    const { _name: name, _card: card, _glove: glove } = this;

    if (name.visible) {
      const meters = name.position.distanceTo(camera.position);

      name.scale.setScalar(meters);
      name.position.y += meters * NAME_RAISED;
      name.quaternion.copy(camera.quaternion);
    }

    towards.copy(glove.position).sub(camera.position).normalize();
    looking.set(0, 0, -1).applyQuaternion(camera.quaternion);
    card.visible =
      this._isBusy &&
      towards.dot(looking) > (card.visible ? LOOKED_AT.until : LOOKED_AT.from);
    if (!card.visible) return;

    card.position.copy(glove.position);
    card.position.y += CARD_RAISED_METERS;
    card.quaternion.copy(camera.quaternion);
  }

  override dispose(): void {
    this.cockpit.leave();
    this._glove.dispose();
    this._card.dispose();
    this._name.dispose();
    this._ray.geometry.dispose();
    this._ray.material.dispose();
  }

  protected _aimRay(): void {
    const { _glove: glove, _ray: drawn } = this;
    const { ray } = this.raycaster;

    drawn.quaternion.copy(glove.quaternion);
    drawn.position
      .copy(glove.tip)
      .applyQuaternion(glove.quaternion)
      .add(glove.position);
    ray.origin.copy(drawn.position).applyMatrix4(this.matrixWorld);
    ray.direction
      .set(0, 0, -1)
      .applyQuaternion(drawn.quaternion)
      .transformDirection(this.matrixWorld);
    ray.origin.addScaledVector(ray.direction, -BEHIND_METERS);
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
      this._ray.visible = meters !== null;
    } else this._pointInScene();
  }

  /** What is outlined is known by one name: it is this hand's if it changed it. */
  protected _pointInScene(): void {
    const { scene } = this;

    if (!scene) {
      this._show(null, null);
      this._ray.visible = false;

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
    pulse(this.source, PRESS.strength, PRESS.milliseconds);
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
      this.item ?? (cockpitInReach() ? this.cockpit.key : this._outline);

    if (key !== null && key !== this._key) {
      pulse(this.source, TICK.strength, TICK.milliseconds);
    }
    this._key = key;
  }

  protected _show(meters: number | null, name: string | null): void {
    this._meters = meters;
    this._ray.visible = true;
    this._ray.scale.set(
      THICKNESS_METERS,
      THICKNESS_METERS,
      Math.max(0.001, meters ?? RAY_METERS),
    );
    this._name.visible = meters !== null && name !== null;
    if (meters === null || name === null) return;

    this._name.say(name);
    this._name.position
      .set(0, 0, -Math.max(0, meters))
      .applyQuaternion(this._ray.quaternion)
      .add(this._ray.position);
  }
}
