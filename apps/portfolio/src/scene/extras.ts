import type { Object3D } from "three";

/**
 * A number the model's maker wrote on a node, in the unit its name says.
 * A node without it is an old export, and stops the scene there.
 */
export const readNumber = (node: Object3D, name: string): number => {
  const value: unknown = node.userData[name];

  if (typeof value !== "number") {
    throw new TypeError(`${node.name} has no ${name}: check its export`);
  }

  return value;
};
