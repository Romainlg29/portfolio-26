import type { Mesh, Object3D } from "three";

/** Every mesh under a node, itself included. */
export const meshesOf = (root: Object3D): Mesh[] => {
  const meshes: Mesh[] = [];

  root.traverse((node) => {
    if ("isMesh" in node) meshes.push(node as Mesh);
  });

  return meshes;
};
