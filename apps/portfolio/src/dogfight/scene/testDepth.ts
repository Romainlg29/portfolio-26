import type { Material, Mesh, Object3D } from "three";
import { isHeadset } from "@/quality/isHeadset";

const isMesh = (object: Object3D): object is Mesh<never, Material> =>
  "isMesh" in object;

/** Those that are tested whatever aeronautic says as they are drawn. */
const tested = new WeakSet<Object3D>();

/** On the headset's flat page aeronautic turns the test off, right before each draw. */
const keepTested = (mesh: Mesh<never, Material>): void => {
  if (tested.has(mesh)) return;

  const { onBeforeRender } = mesh;

  tested.add(mesh);
  // oxlint-disable-next-line max-params -- Three gives as many
  mesh.onBeforeRender = (renderer, scene, camera, shape, material, group) => {
    onBeforeRender.call(mesh, renderer, scene, camera, shape, material, group);
    mesh.material.depthTest = true;
  };
};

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

  if (isMesh(object)) {
    object.material.depthTest = true;
    keepTested(object);
  }
  for (const child of object.children) testDepth(child);
};
