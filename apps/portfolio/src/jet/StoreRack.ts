import {
  FrontSide,
  Group,
  InstancedMesh,
  Matrix4,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { showReflected } from "@/hangar";
import { meshesOf } from "@/scene/meshesOf";
import {
  type Assignment,
  fittingAt,
  type HardpointId,
  hardpoints,
  type Load,
  loadOf,
  MOST_ON_A_RACK,
  PYLON,
  pylonsOf,
  RACKS,
  stationsOf,
  type StoreKind,
} from "./hardpoints";
import { Finishes, joinByFinish, partIn } from "./joinByFinish";
import { type PartLight, storeLight } from "./partLight";
import { createRack } from "./rackGeometry";

/** The visible parts' rule for the bay hides it by this name. */
const BAY_STORES = "BAY_Stores";
const WING_STORES = "WING_Stores";
/** Where a pylon holds its store. */
const PYLON_HOOK = "HP_Pylon_C";

/** Under a wing: half the strips' light, and none of the bay's lamps. */
const underWing: PartLight = { share: 0.55 };

/**
 * As many as a place can have, and the same in both: a shader has it written
 * in, and there would be one for the bay and one for the wings. Under a wing
 * that is a full rack on every pylon.
 */
export const MOST_OF_A_KIND = Math.max(
  hardpoints.filter(({ place }) => place === "bay").length,
  hardpoints.filter(({ place }) => place === "wing").length * MOST_ON_A_RACK,
);

type Hung = StoreKind | typeof PYLON;

/** Where to draw each batch, by its name. */
type Places = Map<string, Matrix4[]>;

const addPlace = (places: Places, name: string, place: Matrix4): void =>
  void places.set(name, [...(places.get(name) ?? []), place]);

/** What a rack for so many is called among the batches. */
const rackNamed = (count: number): string => `rack ${count}`;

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

/** The stores that hang at a place, each once, alone or on a rack. */
const kindsAt = (id: HardpointId): ReadonlySet<StoreKind> =>
  new Set(fittingAt(id).map((load) => loadOf(load).kind));

/** The paint of the pylon, which its racks have too. */
const paintOf = (pylon: Object3D): MeshStandardMaterial | undefined =>
  meshesOf(pylon)
    .map(({ material }) => material as MeshStandardMaterial)
    .find(({ side }) => side === FrontSide);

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
 * each of its finishes, so another loadout only moves them, as does a finer
 * jet in the place of the coarser one: nothing is built.
 */
export class StoreRack {
  readonly bay = new Group();
  readonly wings = new Group();

  protected _places: ReadonlyMap<HardpointId, Matrix4> = new Map();
  /** From a wing's hardpoint to where its pylon holds a store */
  protected readonly _hook = new Matrix4();
  protected readonly _batches = new Map<string, Batch>();

  /** @param library The scene of `stores.glb` */
  constructor(library: Object3D) {
    this.bay.name = BAY_STORES;
    this.wings.name = WING_STORES;
    library.updateWorldMatrix(true, true);

    const pylon = findStore(library, PYLON);
    const hook = pylon?.getObjectByName(PYLON_HOOK);

    if (pylon && hook) this._hook.copy(placeIn(hook, pylon));

    for (const kind of kindsAt("bay-1")) {
      this._prepare(this.bay, kind, findStore(library, kind), storeLight);
    }
    for (const kind of [...kindsAt("left-wing-1"), PYLON] as const) {
      this._prepare(this.wings, kind, findStore(library, kind), underWing);
    }

    const paint = pylon && paintOf(pylon);

    if (!paint) return;
    for (const count of RACKS) {
      const rack = createRack(count, paint);

      this._prepare(this.wings, rackNamed(count), rack, underWing);
    }
  }

  /** Puts it on a model of the jet, off the one it was on. */
  moveTo(jet: Object3D): void {
    this._places = findPlaces(jet);
    jet.add(this.bay, this.wings);
  }

  /** Hangs what is assigned, and nothing else. */
  hang(assignment: Assignment, arePylonsFitted: boolean): void {
    const pylons = pylonsOf(assignment, arePylonsFitted);
    const places: Places = new Map();

    for (const { id, place } of hardpoints) {
      const load = assignment[id];
      const at = this._places.get(id)!;

      if (load && place === "bay") {
        addPlace(places, `${BAY_STORES} ${loadOf(load).kind}`, at);
      }
      if (load && place === "wing") {
        this._hangUnder(places, loadOf(load), at.clone().multiply(this._hook));
      }
      if (pylons.includes(id)) addPlace(places, `${WING_STORES} ${PYLON}`, at);
    }

    for (const [key, batch] of this._batches) {
      this._fill(batch, places.get(key) ?? []);
    }
  }

  /** Places each store of a load under a pylon's hook, and its rack if any. */
  protected _hangUnder(
    places: Places,
    { kind, count }: Load,
    hook: Matrix4,
  ): void {
    for (const station of stationsOf(count)) {
      const place = new Matrix4().makeTranslation(...station).premultiply(hook);

      addPlace(places, `${WING_STORES} ${kind}`, place);
    }
    if (count > 1) {
      addPlace(places, `${WING_STORES} ${rackNamed(count)}`, hook);
    }
  }

  /** Makes the draws of a kind; an old `stores.glb` may not have it. */
  protected _prepare(
    group: Group,
    name: string,
    store: Object3D | null,
    light: PartLight,
  ): void {
    if (store === null) return;

    const isBay = group === this.bay;
    const parts = meshesOf(store).map((mesh) => partIn(mesh, store, light));
    const meshes = joinByFinish(parts, finishes).map(
      ({ geometry, material }) => {
        const mesh = new InstancedMesh(geometry, material, MOST_OF_A_KIND);

        // In its place from now on, for its shaders to be made ahead: hidden by
        // its count, as `showParts` shows what it has no name for
        mesh.count = 0;
        if (!isBay) showReflected(mesh);
        group.add(mesh);

        return mesh;
      },
    );

    this._batches.set(`${group.name} ${name}`, { meshes });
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
