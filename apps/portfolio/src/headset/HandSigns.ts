import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Vector3,
} from "three";
import type { BoardEntry } from "@/deck/board";
import type { Glove } from "./Glove";
import { HintCard } from "./HintCard";
import { glowAsScreens, ORDER, OVER_ALL } from "./overlay";
import { Plate } from "./Plate";

/** How far a ray is drawn that meets nothing. */
const RAY_METERS = 1.2;
const THICKNESS_METERS = 0.0025;
/** How high the name's plate is, a metre away, and how far over its place. */
const NAME_METERS = 0.032;
const NAME_RAISED = 0.05;
/** What a hand is at is named clear of its fingers. */
const OVER_HAND_METERS = 0.03;
/** The card stands over the hand, and is there while the hand is looked at. */
const CARD_RAISED_METERS = 0.09;
const LOOKED_AT = { from: Math.cos(0.3), until: Math.cos(0.45) } as const;

const towards = new Vector3();
const looking = new Vector3();

/**
 * What is drawn about a hand: the ray from its finger, the name of what it is
 * on, and the card that says what its buttons do.
 */
export class HandSigns extends Group {
  protected readonly _card = new HintCard();
  protected readonly _name = new Plate(NAME_METERS);
  protected readonly _ray = new Mesh(
    new BoxGeometry(1, 1, 1).translate(0, 0, -0.5),
    new MeshBasicMaterial({ ...OVER_ALL, opacity: 0.7 }),
  );

  constructor() {
    super();
    this._ray.renderOrder = ORDER.ray;
    this._ray.frustumCulled = false;
    glowAsScreens(this._ray);
    this.add(this._ray, this._name, this._card);
  }

  /** What the buttons do, for the card. */
  hint(rows: readonly BoardEntry[]): void {
    this._card.say(rows);
  }

  /** Has the ray begin at the finger's end. */
  aim({ tip, position, quaternion }: Glove): void {
    this._ray.quaternion.copy(quaternion);
    this._ray.position.copy(tip).applyQuaternion(quaternion).add(position);
    this._name.visible = false;
  }

  /** Where the ray begins, in the hand's frame. */
  get start(): Readonly<Vector3> {
    return this._ray.position;
  }

  /**
   * Draws the ray, and names what is at its end.
   * @param meters How long it is, or null for one that meets nothing
   */
  reach(meters: number | null, name: string | null): void {
    const { _ray: ray, _name: plate } = this;
    const length = Math.max(0.001, meters ?? RAY_METERS);

    ray.visible = true;
    ray.scale.set(THICKNESS_METERS, THICKNESS_METERS, length);
    plate.visible = meters !== null && name !== null;
    if (meters === null || name === null) return;

    plate.say(name);
    plate.position
      .set(0, 0, -Math.max(0, meters))
      .applyQuaternion(ray.quaternion)
      .add(ray.position);
  }

  hideRay(): void {
    this._ray.visible = false;
  }

  /** Names what the hand itself is at, and points nowhere. */
  nameAt(place: Vector3, name: string | null): void {
    this.hideRay();
    this._name.visible = name !== null;
    if (name === null) return;

    this._name.say(name);
    this._name.position.copy(place);
    this._name.position.y += OVER_HAND_METERS;
  }

  /**
   * Turns what is read to the eyes, and keeps it as large at any distance.
   * @param hand Where the hand is
   * @param hasButtons Whether its buttons do what the card says
   */
  faceTo(camera: PerspectiveCamera, hand: Vector3, hasButtons: boolean): void {
    const { _name: name, _card: card } = this;

    if (name.visible) {
      const meters = name.position.distanceTo(camera.position);

      name.scale.setScalar(meters);
      name.position.y += meters * NAME_RAISED;
      name.quaternion.copy(camera.quaternion);
    }

    towards.copy(hand).sub(camera.position).normalize();
    looking.set(0, 0, -1).applyQuaternion(camera.quaternion);
    card.visible =
      hasButtons &&
      towards.dot(looking) > (card.visible ? LOOKED_AT.until : LOOKED_AT.from);
    if (!card.visible) return;

    card.position.copy(hand);
    card.position.y += CARD_RAISED_METERS;
    card.quaternion.copy(camera.quaternion);
  }

  override dispose(): void {
    this._card.dispose();
    this._name.dispose();
    this._ray.geometry.dispose();
    this._ray.material.dispose();
  }
}
