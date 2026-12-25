import { Group, InstancedMesh, Matrix4, type Object3D } from "three";
import { showReflected } from "@/hangar";
import { meshesOf } from "@/scene/meshesOf";
import {
  type Assignment,
  fittingAt,
  type HardpointId,
  hardpoints,
  PYLON,
  pylonsOf,
  type StoreKind,
} from "./hardpoints";
import { Finishes, joinByFinish, partIn } from "./joinByFinish";
import { type PartLight, storeLight } from "./partLight";

/** The visible parts' rule for the bay hides it by this name. */
const BAY_STORES = "BAY_Stores";
const WING_STORES = "WING_Stores";
/** Where a pylon holds its store. */
const PYLON_HOOK = "HP_Pylon_C";

/** Under a wing: half the strips' light, and none of the bay's lamps. */
const underWing: PartLight = { share: 0.55 };

type Hung = StoreKind | typeof PYLON;

/** The draws of one kind in one place, for as many of it as there can be. */
type Batch = { meshes: readonly InstancedMesh[] };

const finishes = new Finishes();

const findStore = (library: Object3D, kind: Hung): Object3D | null => {
  let store: Object3D | null = null;

  library.traverse((node) => {
    if ((node.userData as { store_kind?: string }).store_kind === kind) {
      store = node;
    }
  });

  return store;
};

/** Where a node is in the frame of one above it. */
const placeIn = (node: Object3D, root: Object3D): Matrix4 =>
  root.matrixWorld.clone().invert().multiply(node.matrixWorld);

const findPlaces = (jet: Object3D): ReadonlyMap<HardpointId, Matrix4> => {
  jet.updateWorldMatrix(true, true);

  return new Map(
    hardpoints.map(({ id, node: name, at }) => {
      const node = jet.getObjectByName(name);

      return [
        id,
        node ? placeIn(node, jet) : new Matrix4().makeTranslation(...at),
      ];
    }),
  );
};

/**
 * What hangs from the jet. Every kind is made once, as one instanced mesh for
 * each of its finishes, so another loadout only moves them: nothing is built.
 */
export class StoreRack {
  readonly bay = new Group();
  readonly wings = new Group();

  protected readonly _places: ReadonlyMap<HardpointId, Matrix4>;
  /** From a wing's hardpoint to where its pylon holds a store */
  protected readonly _hook = new Matrix4();
  protected readonly _batches = new Map<string, Batch>();

  /**
   * @param library The scene of `stores.glb`
   * @param jet The model it hangs from
   */
  constructor(library: Object3D, jet: Object3D) {
    this.bay.name = BAY_STORES;
    this.wings.name = WING_STORES;
    this._places = findPlaces(jet);
    library.updateWorldMatrix(true, true);

    const pylon = findStore(library, PYLON);
    const hook = pylon?.getObjectByName(PYLON_HOOK);

    if (pylon && hook) this._hook.copy(placeIn(hook, pylon));

    for (const kind of fittingAt("bay-1")) {
      this._prepare(this.bay, library, kind, storeLight);
    }
    for (const kind of [...fittingAt("left-wing-1"), PYLON] as const) {
      this._prepare(this.wings, library, kind, underWing);
    }
  }

  /** Hangs what is assigned, and nothing else. */
  hang(assignment: Assignment, arePylonsFitted: boolean): void {
    const pylons = pylonsOf(assignment, arePylonsFitted);
    const places = new Map<string, Matrix4[]>();
    const place = (key: string, matrix: Matrix4) =>
      void places.set(key, [...(places.get(key) ?? []), matrix]);

    for (const { id, place: side } of hardpoints) {
      const kind = assignment[id];
      const at = this._places.get(id)!;

      if (side === "bay" && kind) place(`${BAY_STORES} ${kind}`, at);
      if (side === "wing" && kind) {
        place(`${WING_STORES} ${kind}`, at.clone().multiply(this._hook));
      }
      if (pylons.includes(id)) place(`${WING_STORES} ${PYLON}`, at);
    }

    for (const [key, batch] of this._batches) {
      this._fill(batch, places.get(key) ?? []);
    }
  }

  /** Every draw there may be, hung or not, for its shaders to be made. */
  get meshes(): readonly InstancedMesh[] {
    return [...this._batches.values()].flatMap(({ meshes }) => meshes);
  }

  dispose(): void {
    for (const { meshes } of this._batches.values()) {
      for (const mesh of meshes) mesh.dispose();
    }
    this.bay.removeFromParent();
    this.wings.removeFromParent();
  }

  /** Makes the draws of a kind; an old `stores.glb` may not have it. */
  protected _prepare(
    group: Group,
    library: Object3D,
    kind: Hung,
    light: PartLight,
  ): void {
    const store = findStore(library, kind);

    if (store === null) return;

    const isBay = group === this.bay;
    const count = hardpoints.filter(
      ({ place }) => (place === "bay") === isBay,
    ).length;
    const parts = meshesOf(store).map((mesh) => partIn(mesh, store, light));
    const meshes = joinByFinish(parts, finishes).map(
      ({ geometry, material }) => {
        const mesh = new InstancedMesh(geometry, material, count);

        // In its place from now on, for its shaders to be made ahead: hidden by
        // its count, as `showParts` shows what it has no name for
        mesh.count = 0;
        if (!isBay) showReflected(mesh);
        group.add(mesh);

        return mesh;
      },
    );

    this._batches.set(`${group.name} ${kind}`, { meshes });
  }

  protected _fill({ meshes }: Batch, places: readonly Matrix4[]): void {
    for (const mesh of meshes) {
      for (const [index, place] of places.entries()) {
        mesh.setMatrixAt(index, place);
      }
      mesh.count = places.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}
