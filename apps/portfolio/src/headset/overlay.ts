import type {
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
} from "three";
import { Quaternion, Vector3 } from "three";
import { screenGlow } from "@/scene/leaveLight";

/** After all that is in the world, in this order. */
export const ORDER = {
  night: 999,
  picture: 1000,
  words: 1001,
  blackout: 1002,
  visor: 1003,
  ray: 1004,
};

/** Has a mesh be drawn over the world, whatever stands before it. */
export const OVER_ALL = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  fog: false,
} as const;

/**
 * Has a mesh glow as the screens do: behind a menu the cockpit is dark, and what a
 * hand points with would be as dark as the rest.
 */
export const glowAsScreens = (
  mesh: Mesh<BufferGeometry, MeshBasicMaterial>,
): void => {
  mesh.onBeforeRender = () => {
    mesh.material.color.setScalar(screenGlow.value);
  };
};

const place = new Vector3();
const attitude = new Quaternion();
const ahead = new Vector3();

/**
 * Hangs a mesh before the eyes, however the head turns. It is part of something
 * that has no parent but the scene.
 * @param looked Which way it hangs in the world, if not where the eyes look now
 * @hot
 */
export const hangBefore = (
  mesh: Mesh,
  camera: PerspectiveCamera,
  meters: number,
  looked?: Quaternion,
): void => {
  const inside = mesh.parent!;

  camera.getWorldPosition(place);
  if (looked) attitude.copy(looked);
  else camera.getWorldQuaternion(attitude);
  ahead.set(0, 0, -meters).applyQuaternion(attitude);
  mesh.position.copy(inside.worldToLocal(place.add(ahead)));
  mesh.quaternion.copy(inside.quaternion).invert().multiply(attitude);
};
