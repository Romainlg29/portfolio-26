import type { Object3D } from "three";
import type { PYLON, StoreKind } from "./hardpoints";

/** What a store, or the pylon, is called in `stores.glb`. */
export type Hung = StoreKind | typeof PYLON;

/** Its model, in the scene of `stores.glb`; an old one may not have it. */
export const findStore = (library: Object3D, kind: Hung): Object3D | null => {
  let store: Object3D | null = null;

  library.traverse((node) => {
    if ((node.userData as { store_kind?: string }).store_kind === kind) {
      store = node;
    }
  });

  return store;
};
