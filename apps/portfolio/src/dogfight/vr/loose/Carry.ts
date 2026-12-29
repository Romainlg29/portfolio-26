import { Matrix4, Quaternion, type Raycaster, Vector3 } from "three";
import { HANGS_METERS, type Hung } from "@/deck/arrangement";
import { faceSeat } from "./hang";

/** Where a hand is in the cockpit, and how it is turned. */
export type Holding = { readonly place: Vector3; readonly turn: Quaternion };

/** An arm is short: what it holds goes so much farther than the hand itself. */
const REACHES = 2.5;
/** A hand this near to the eyes counts as no nearer. */
const LEAST_REACH = 0.15;
/** How much farther a thumb pushes something in a second. */
const PUSHES = 1.4;
/** A hand trembles, and what is far off would with it. */
const SETTLES_SECONDS = 0.05;

const inverse = new Matrix4();
const along = new Quaternion();
const wanted = new Vector3();
const turned = new Quaternion();
const facing = new Quaternion();

/** Reads where a hand is in something that hangs in the world. */
export const holdingIn = (
  world: Matrix4,
  { raycaster, turn }: { raycaster: Raycaster; turn: Quaternion },
  into: Holding,
): Holding => {
  inverse.copy(world).invert();
  into.place.copy(raycaster.ray.origin).applyMatrix4(inverse);
  into.turn.copy(turn).premultiply(along.setFromRotationMatrix(inverse));

  return into;
};

export const createHolding = (): Holding => ({
  place: new Vector3(),
  turn: new Quaternion(),
});

/**
 * How a hand moves what it holds, as a headset moves its windows: it stays at the
 * end of the ray, comes nearer as the hand is drawn back, and always faces the eyes.
 */
export class Carry {
  protected readonly _place = new Vector3();
  protected readonly _turn = new Quaternion();
  /** From the hand to it, as the hand was turned */
  protected readonly _offset = new Vector3();
  protected _reach = 1;
  protected _pushed = 1;
  protected _isFixed = false;

  /** @param from How far from the eyes the hand was when it closed, and what a thumb made of the distance, if that was before */
  take(
    hand: Holding,
    { x, y, z, turn, isFixed }: Hung,
    from: { reach: number; pushed: number } | null = null,
  ): void {
    this._place.set(x, y, z);
    this._turn.fromArray(turn).normalize();
    turned.copy(hand.turn).invert();
    this._offset.copy(this._place).sub(hand.place).applyQuaternion(turned);
    this._reach = from?.reach ?? reachOf(hand);
    this._pushed = from?.pushed ?? 1;
    this._isFixed = isFixed;
  }

  /**
   * Has it go with the hand.
   * @param push Of the thumb: -1 is away
   * @returns Where it hangs now
   */
  move(hand: Holding, push: number, seconds: number): Hung {
    const { _place: place, _turn: turn } = this;

    this._pushed *= pushedBy(push, seconds);

    const far = stretchOf(hand, this._reach) * this._pushed;
    const settles = 1 - Math.exp(-seconds / SETTLES_SECONDS);

    wanted
      .copy(this._offset)
      .multiplyScalar(far)
      .applyQuaternion(hand.turn)
      .add(hand.place)
      .clampLength(HANGS_METERS.least, HANGS_METERS.most);
    place.lerp(wanted, settles);
    turn.slerp(faceSeat(place, facing), settles);

    const { x, y, z } = place;

    return {
      x,
      y,
      z,
      turn: [turn.x, turn.y, turn.z, turn.w],
      isFixed: this._isFixed,
    };
  }
}

/** What a thumb makes of a distance: -1 is away. */
export const pushedBy = (push: number, seconds: number): number =>
  Math.exp(-push * PUSHES * seconds);

/** How far a hand is from the eyes of the seat. */
export const reachOf = ({ place }: Holding): number =>
  Math.max(place.length(), LEAST_REACH);

/** How much farther off something is by what the hand was drawn back or pushed. */
export const stretchOf = (hand: Holding, reach: number): number =>
  (reachOf(hand) / reach) ** REACHES;
