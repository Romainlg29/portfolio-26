import type { Material, Mesh, Object3D } from "three";
import { isHeadset } from "@/quality/isHeadset";

const isMesh = (object: Object3D): object is Mesh<never, Material> =>
  "isMesh" in object;

/**
 * Has flames and smoke be hidden by what is before them on a headset too.
 * Aeronautic hides them by a copy of the picture's depth, which there is always
 * empty (`fitHeadset`): they would be drawn over the cockpit.
 *
 * To be called in each frame: some make a new material when they are set anew.
 * @hot
 */
export const testDepth = (object: Object3D): void => {
  if (!isHeadset()) return;

  if (isMesh(object)) object.material.depthTest = true;
  for (const child of object.children) testDepth(child);
};
