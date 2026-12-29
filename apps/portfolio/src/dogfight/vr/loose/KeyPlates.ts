import { Group, type Quaternion, type Raycaster, type Vector3 } from "three";
import { type Item, meetObject, type Met } from "@/headset/panel";
import { Plate } from "@/headset/Plate";
import type { ArrangeKey } from "../../hud/arrange/arrangeKeys";

const PLATE_METERS = 0.045;
const COLUMN_METERS = 0.3;
const ROW_METERS = 0.06;
const COLUMNS = 3;
/** As many keys as there are at once. */
const MOST_KEYS = 9;
/** Where they were made to be read from. */
const READ_METERS = 0.97;

type Key = Item & { plate: Plate };

/** Some keys that a hand presses, in rows, and a line over them. */
export class KeyPlates extends Group {
  protected readonly _title = new Plate(PLATE_METERS);
  protected readonly _keys: readonly Key[];
  protected _shown: readonly ArrangeKey[] = [];

  constructor() {
    super();
    this._keys = Array.from({ length: MOST_KEYS }, (_key, index) => ({
      name: null,
      plate: new Plate(PLATE_METERS),
      press: () => this._shown[index]?.press(),
    }));
    this.add(this._title, ...this._keys.map(({ plate }) => plate));
  }

  /** Shows them, lights what the hands are on, and hides the rest. */
  show(
    keys: readonly ArrangeKey[],
    title: string | null,
    items: readonly (Item | null)[],
  ): void {
    this._shown = keys;
    this._title.visible = title !== null && keys.length > 0;
    if (title !== null) this._title.say(title);
    for (const [index, key] of this._keys.entries()) {
      const words = keys[index]?.name;
      const row = Math.floor(index / COLUMNS);
      const count = Math.min(keys.length - row * COLUMNS, COLUMNS);

      key.plate.visible = words !== undefined;
      if (words === undefined) continue;

      key.plate.position.set(
        ((index % COLUMNS) - (count - 1) / 2) * COLUMN_METERS,
        -(row + 1) * ROW_METERS,
        0,
      );
      key.plate.say(words, items.includes(key));
    }
  }

  /** Has them under something, as large to the eyes as they are elsewhere. */
  hangUnder(place: Vector3, turn: Quaternion, meters: number): void {
    this.scale.setScalar(place.length() / READ_METERS);
    this.quaternion.copy(turn);
    this.position.set(0, -meters, 0).applyQuaternion(turn).add(place);
    // The first row is under where they hang already
    this.translateY(ROW_METERS * 0.5 * this.scale.y);
  }

  meet(raycaster: Raycaster): Met | null {
    for (const key of this._keys) {
      const hit = key.plate.visible ? meetObject(raycaster, key.plate) : null;

      if (hit) return { item: key, distance: hit.distance };
    }

    return null;
  }

  override dispose(): void {
    this._title.dispose();
    for (const { plate } of this._keys) plate.dispose();
  }
}
