import { Group, InstancedMesh, type Matrix4, type Object3D } from "three";
import { meshesOf } from "@/scene/meshesOf";
import { Finishes, joinByFinish, partIn } from "./joinByFinish";
import { hardpointName, type StoreKind } from "./loadouts";
import { storeLight } from "./partLight";

/** The visible parts' rule for the bay hides it by this name. */
const GROUP_NAME = "BAY_Stores";

const kindOf = (node: Object3D): string | undefined =>
  (node.userData as { store_kind?: string }).store_kind;

const findStore = (library: Object3D, kind: StoreKind): Object3D => {
  let store: Object3D | null = null;

  library.traverse((node) => {
    if (kindOf(node) === kind) store = node;
  });

  if (store === null) throw new Error(`stores.glb has no ${kind}`);

  return store;
};

/** Where each hardpoint holding a kind is, in the jet's frame. */
const placesOf = (
  jet: Object3D,
  stores: readonly (StoreKind | null)[],
  kind: StoreKind,
): Matrix4[] => {
  jet.updateWorldMatrix(true, true);

  const toJet = jet.matrixWorld.clone().invert();

  return stores.flatMap((store, index) => {
    const hardpoint = jet.getObjectByName(hardpointName(index));

    return store === kind && hardpoint
      ? [toJet.clone().multiply(hardpoint.matrixWorld)]
      : [];
  });
};

const finishes = new Finishes();

/**
 * Hangs a loadout in the bay: one instanced mesh for each finish of a kind,
 * however many of it there are.
 */
export const hangStores = (
  library: Object3D,
  jet: Object3D,
  stores: readonly (StoreKind | null)[],
): Object3D => {
  const group = new Group();

  group.name = GROUP_NAME;
  library.updateWorldMatrix(true, true);

  for (const kind of new Set(stores)) {
    if (kind === null) continue;

    const store = findStore(library, kind);
    const places = placesOf(jet, stores, kind);
    const parts = meshesOf(store).map((mesh) =>
      partIn(mesh, store, storeLight),
    );

    for (const { geometry, material } of joinByFinish(parts, finishes)) {
      const instances = new InstancedMesh(geometry, material, places.length);

      for (const [index, place] of places.entries()) {
        instances.setMatrixAt(index, place);
      }
      group.add(instances);
    }
  }

  return group;
};
