import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Raycaster,
} from "three";
import { buttonName } from "@/access/buttonName";
import { useOutlines } from "@/access/outlined";
import { OUTLINE_NAMES } from "@/access/outlineNames";
import { ORDER, OVER_ALL } from "@/dogfight/vr/overlay";
import { CockpitHand } from "./CockpitHand";
import { cockpitInReach } from "./cockpitInReach";
import { type Item, meetFirst, type Panel } from "./panel";
import { Plate } from "./Plate";
import type { SceneHand } from "./SceneHand";

/** How far a ray is drawn that meets nothing, and how far one reaches. */
const RAY_METERS = 1.2;
const REACH_METERS = 60;
/** In the seat nothing is farther off than this. */
const SEAT_METERS = 1.6;
const THICKNESS_METERS = 0.0025;
/** How high the name's plate is, a metre away, and how far over the ray. */
const NAME_METERS = 0.032;
const NAME_RAISED = 0.05;

const nameOfOutline = (): string | null => {
  const { hovered } = useOutlines.getState();

  if (hovered === null) return null;

  return hovered === "button"
    ? buttonName()
    : (OUTLINE_NAMES.get(hovered) ?? null);
};

/**
 * One hand of the wearer: its ray, the name of what it is on, and what its
 * trigger, or its fingertips together, does there.
 */
export class Hand extends Group {
  readonly raycaster = new Raycaster(undefined, undefined, 0, REACH_METERS);
  readonly cockpit = new CockpitHand();
  readonly scene: SceneHand;
  source: XRInputSource | null = null;
  /** What of the headset's own panels it is on */
  item: Item | null = null;
  protected readonly _name = new Plate(NAME_METERS);
  protected readonly _ray = new Mesh(
    new BoxGeometry(1, 1, 1).translate(0, 0, -0.5),
    new MeshBasicMaterial({ ...OVER_ALL, opacity: 0.7 }),
  );
  /** What the scene called what it is on, as it came to it */
  protected _outline: string | null = null;

  constructor(scene: SceneHand) {
    super();
    this.scene = scene;
    this._ray.renderOrder = ORDER.ray;
    this._ray.frustumCulled = false;
    this.visible = false;
    this.add(this._ray, this._name);
  }

  /** Points where the hand does, or is gone. */
  aim(pose: XRPose | null | undefined): void {
    this.visible = Boolean(pose);
    this._name.visible = false;
    if (!pose) {
      this.leave();

      return;
    }

    const { position, orientation } = pose.transform;
    const { x, y, z, w: real } = orientation;
    const { ray } = this.raycaster;

    this._ray.position.set(position.x, position.y, position.z);
    this._ray.quaternion.set(x, y, z, real);
    ray.origin.copy(this._ray.position);
    ray.direction.set(0, 0, -1).applyQuaternion(this._ray.quaternion);
  }

  /** Finds what the hand is on, the headset's own panels first. */
  point(panels: readonly Panel[]): void {
    const { raycaster } = this;
    const met = meetFirst(raycaster, panels);

    this.item = met?.item ?? null;
    if (met) {
      this.scene.leave();
      this.cockpit.leave();
      this._show(met.distance, met.item.name);
    } else if (cockpitInReach()) {
      raycaster.far = SEAT_METERS;
      this._show(this.cockpit.reach(raycaster), this.cockpit.words);
      raycaster.far = REACH_METERS;
    } else this._pointInScene();
  }

  /** Draws the ray that far, and names nothing. */
  reachTo(meters: number): void {
    this.leave();
    this._show(meters, null);
  }

  /** Has the hand do something else than to point. */
  rest(): void {
    this.leave();
    this.visible = false;
  }

  take(): void {
    if (this.item) return;
    if (cockpitInReach()) this.cockpit.take(this.raycaster);
    else this.scene.take();
  }

  press(): void {
    if (this.item) this.item.press();
    else if (!cockpitInReach()) this.scene.letGo(true);
  }

  letGo(): void {
    this.cockpit.letGo();
    if (!cockpitInReach()) this.scene.letGo(false);
  }

  /** Is on nothing any more. */
  leave(): void {
    if (this.scene.object) this.scene.leave();
    this.cockpit.leave();
    this.item = null;
    this._outline = null;
  }

  /** Turns the name to the eyes, and keeps it as large at any distance. */
  faceTo(camera: PerspectiveCamera): void {
    const { _name: name } = this;

    if (!name.visible) return;

    const meters = name.position.distanceTo(camera.position);

    name.scale.setScalar(meters);
    name.position.y += meters * NAME_RAISED;
    name.quaternion.copy(camera.quaternion);
  }

  override dispose(): void {
    this.cockpit.leave();
    this._name.dispose();
    this._ray.geometry.dispose();
    this._ray.material.dispose();
  }

  /** What is outlined is known by one name: it is this hand's if it changed it. */
  protected _pointInScene(): void {
    const before = nameOfOutline();
    const { object } = this.scene;
    const meters = this.scene.reach(this.raycaster);
    const after = nameOfOutline();

    if (after !== before) this._outline = after;
    else if (this.scene.object !== object) this._outline = null;
    this._show(meters, this._outline);
  }

  protected _show(meters: number | null, name: string | null): void {
    this._ray.scale.set(
      THICKNESS_METERS,
      THICKNESS_METERS,
      meters ?? RAY_METERS,
    );
    this._name.visible = meters !== null && name !== null;
    if (meters === null || name === null) return;

    this._name.say(name);
    this.raycaster.ray.at(meters, this._name.position);
  }
}
