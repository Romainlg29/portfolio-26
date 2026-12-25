import type { Object3D } from "three";
import { REFLECTION_LAYER } from "./layout";

/** Draws a model only in the floor's reflection, for what stands in for it. */
export const showOnlyReflected = (root: Object3D): void => {
  root.traverse((node) => node.layers.set(REFLECTION_LAYER));
};

/** Draws a model in the floor's reflection as well as in the scene. */
export const showReflected = (root: Object3D): void => {
  root.traverse((node) => node.layers.enable(REFLECTION_LAYER));
};
