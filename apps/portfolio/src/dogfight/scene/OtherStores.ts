import { Matrix4, type Vector3Tuple } from "three";
import {
  MOST_ON_A_RACK,
  PYLON,
  RACKS,
  readLoad,
  stationsOf,
  stores,
} from "@/jet/hardpoints";
import type { SeenJet } from "../net/messages";
import { StoreBatch } from "./StoreBatch";
import type { ShapeName, StoreShapes } from "./storeShapes";

/** Where the model's `HP_Wing_…` are, as in `crates/combat/src/loadout.rs`. */
const WING_PLACES = {
  "left-wing-1": [-2.6, -0.19, 1.2],
  "left-wing-2": [-4.1, -0.22, 2.9],
  "right-wing-1": [2.6, -0.19, 1.2],
  "right-wing-2": [4.1, -0.22, 2.9],
} as const;

/** How far under the wing a pylon holds its store: its `HP_Pylon_C`. */
const HOOK_METERS = 0.3;
const MOST_PYLONS = Object.keys(WING_PLACES).length;

const MOST = new Map<ShapeName, number>([
  ...stores.map(({ kind }) => [kind, MOST_PYLONS * MOST_ON_A_RACK] as const),
  [PYLON, MOST_PYLONS],
  ...RACKS.map((count) => [`rack ${count}`, MOST_PYLONS] as const),
]);

const matrix = new Matrix4();

/**
 * What a jet seen from outside shows under its wings: what hangs there in the
 * hangar. Its model hangs nothing there by itself.
 */
export class OtherStores extends StoreBatch {
  protected _shown: SeenJet["wingStores"] | null = null;

  constructor(shapes: StoreShapes) {
    super(shapes, MOST);
  }

  /** @hot */
  show({ wingStores }: Pick<SeenJet, "wingStores">): void {
    if (wingStores !== this._shown) this._hang(wingStores);
  }

  /** Every view has a list of its own, mostly with the same in it. */
  protected _hang(wingStores: SeenJet["wingStores"]): void {
    this._shown = wingStores;
    this.empty();

    for (const id in WING_PLACES) {
      const load = readLoad(wingStores[id] ?? "");

      if (!load) continue;

      const [x, y, z] = WING_PLACES[id as keyof typeof WING_PLACES];
      const hook = y - HOOK_METERS;
      const stations = stationsOf(load.count);

      this._putAt(PYLON, [x, y, z]);
      if (load.count > 1) this._putAt(`rack ${load.count}`, [x, hook, z]);
      for (let index = 0; index < load.left; index += 1) {
        const [aside, down, along] = stations[index]!;

        this._putAt(load.kind, [x + aside, hook + down, z + along]);
      }
    }
  }

  protected _putAt(name: ShapeName, at: Readonly<Vector3Tuple>): void {
    this.put(name, matrix.makeTranslation(...at));
  }
}
