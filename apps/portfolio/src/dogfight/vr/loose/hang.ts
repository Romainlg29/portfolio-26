import { Matrix4, type Object3D, type Quaternion, Vector3 } from "three";
import type { Hung } from "@/deck/arrangement";

/**
 * How large a unit of the display is, a metre off. All that is hung is as large to
 * the eyes at any distance: who brings it nearer wants it nearer, and not larger.
 */
export const UNIT_METERS = 0.00146;

/** Where the eyes are in the cockpit, and which way they look. */
export type Head = { readonly place: Vector3; readonly turn: Quaternion };

const basis = new Matrix4();
const facing = { from: new Vector3(), up: new Vector3(), side: new Vector3() };

/**
 * Hangs something where a hand has put it.
 * @param head Where the eyes are, or null while the display is laid out: then all of
 * it is still, for the pilot to look at each thing
 * @hot
 */
export const hang = (
  object: Object3D,
  { x, y, z, turn, isFixed }: Hung,
  size: number,
  head: Head | null,
): void => {
  const { position, quaternion, scale } = object;

  position.set(x, y, z);
  quaternion.fromArray(turn).normalize();
  scale.setScalar(size * position.length() * UNIT_METERS);
  if (isFixed || !head) return;

  position.applyQuaternion(head.turn).add(head.place);
  quaternion.premultiply(head.turn);
};

/** Turns something at a place to the eyes of the seat, and holds it upright. */
export const faceSeat = (place: Vector3, into: Quaternion): Quaternion => {
  const { from, up, side } = facing;

  from.copy(place).negate().normalize();
  side.set(0, 1, 0).cross(from).normalize();
  up.crossVectors(from, side);

  return into.setFromRotationMatrix(basis.makeBasis(side, up, from));
};
