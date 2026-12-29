import {
  Group,
  Matrix4,
  type Mesh,
  Plane,
  Ray,
  type Raycaster,
  Vector3,
} from "three";
import { thumbOf } from "@/headset/gamepad";
import { type Item, meetObject, type Met, type Panel } from "@/headset/panel";
import { Plate } from "@/headset/Plate";
import type { GrippingHands } from "@/headset/SeatGrips";
import type { Arranger } from "../hud/arrange/Arranger";
import {
  describeSubject,
  readArrangeKeys,
  resize,
} from "../hud/arrange/arrangeKeys";
import { useArranging } from "../hud/arrange/useArranging";
import type { Visor } from "../hud/Scope";

/** Under the display, leaning to the eyes. */
const PLACE = { x: 0, y: -0.46, z: -0.85 } as const;
const PLATE_METERS = 0.045;
const COLUMN_METERS = 0.3;
const ROW_METERS = 0.06;
const COLUMNS = 3;
/** As many keys as there are at once. */
const MOST_KEYS = 12;
/** The display itself is too far off for a ray to be seen that long. */
const RAY_METERS = 2;
/** How much larger a thumb makes something in a second, pushed all the way. */
const GROWS = 0.8;

type Key = Item & { plate: Plate };

/** The display as it hangs before the eyes. */
type HungVisor = Pick<Mesh, "matrixWorld"> & {
  readonly face: Pick<Visor, "side">;
  readonly sideMeters: number;
};

/** The keys to lay out the display with, and the display for hands to drag. */
export class ArrangeDesk extends Group implements Panel {
  protected readonly _arranger: Arranger;
  protected readonly _visor: HungVisor;
  protected readonly _title = new Plate(PLATE_METERS);
  protected readonly _keys: readonly Key[];
  /** The ray of the hand that drags something */
  protected _dragger: Raycaster | null = null;
  /** The display: whatever a hand points at, no switch behind it is thrown */
  protected readonly _display: Item = {
    name: null,
    press: () => {},
    take: (raycaster) => this._take(raycaster),
    letGo: () => this._letGo(),
  };
  protected _isResizing = false;
  protected readonly _ray = new Ray();
  protected readonly _inverse = new Matrix4();
  protected readonly _plane = new Plane(new Vector3(0, 0, 1));
  protected readonly _point = new Vector3();

  constructor(arranger: Arranger, visor: HungVisor) {
    super();
    this._arranger = arranger;
    this._visor = visor;
    this._keys = Array.from({ length: MOST_KEYS }, (_key, index) => ({
      name: null,
      plate: new Plate(PLATE_METERS),
      press: () => readArrangeKeys()[index]?.press(),
    }));
    for (const [index, { plate }] of this._keys.entries()) {
      plate.position.set(
        ((index % COLUMNS) - (COLUMNS - 1) / 2) * COLUMN_METERS,
        -(Math.floor(index / COLUMNS) + 1) * ROW_METERS,
        0,
      );
      this.add(plate);
    }
    this.add(this._title);
    this.position.set(PLACE.x, PLACE.y, PLACE.z);
    this.lookAt(0, 0, 0);
  }

  meet(raycaster: Raycaster): Met | null {
    if (!this._isOn) return null;

    if (raycaster === this._dragger) {
      const point = this._pointOf(raycaster);

      if (point) this._arranger.move(point);

      return { item: this._display, distance: RAY_METERS };
    }

    for (const key of this._keys) {
      const hit = key.plate.visible ? meetObject(raycaster, key.plate) : null;

      if (hit) return { item: key, distance: hit.distance };
    }

    return { item: this._display, distance: RAY_METERS };
  }

  light(items: readonly (Item | null)[]): void {
    const keys = this._isOn ? readArrangeKeys() : [];

    this._title.visible = this._isOn;
    if (this._isOn) this._title.say(describeSubject());
    for (const [index, key] of this._keys.entries()) {
      const words = keys[index]?.name;

      key.plate.visible = words !== undefined;
      if (words !== undefined) key.plate.say(words, items.includes(key));
    }
  }

  /** Has either thumb make what is chosen larger or smaller. */
  steer({ left, right }: GrippingHands, seconds: number): void {
    const { subject } = useArranging.getState();

    if (!this._isOn || subject === "all" || subject === "circle") return;

    const push = -(
      thumbOf(left.source, "down") + thumbOf(right.source, "down")
    );

    if (push !== 0) resize(subject, push * GROWS * seconds, false);
    // Kept once the thumb rests, and not in every frame
    else if (this._isResizing) resize(subject, 0);
    this._isResizing = push !== 0;
  }

  override dispose(): void {
    this._letGo();
    this._title.dispose();
    for (const { plate } of this._keys) plate.dispose();
  }

  protected get _isOn(): boolean {
    return useArranging.getState().isOn;
  }

  protected _take(raycaster: Raycaster): void {
    const point = this._pointOf(raycaster);

    if (this._dragger || !point) return;

    this._arranger.take(point);
    if (this._arranger.isHolding) this._dragger = raycaster;
  }

  protected _letGo(): void {
    if (!this._dragger) return;

    this._dragger = null;
    this._arranger.letGo();
  }

  /** Where on the display a ray points, in the units that it is drawn in. */
  protected _pointOf({ ray }: Raycaster): { x: number; y: number } | null {
    const { _visor: visor, _point: point } = this;
    const { face, sideMeters } = visor;

    this._ray
      .copy(ray)
      .applyMatrix4(this._inverse.copy(visor.matrixWorld).invert());
    if (!this._ray.intersectPlane(this._plane, point)) return null;

    return {
      x: (point.x / sideMeters + 0.5) * face.side,
      y: (0.5 - point.y / sideMeters) * face.side,
    };
  }
}
