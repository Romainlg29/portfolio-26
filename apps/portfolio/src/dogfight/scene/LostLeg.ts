import { MathUtils, Matrix4, type Object3D, Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";
import type { GroundHeight } from "../combat/wreckOf";
import { eitherWay } from "./scatter";

const GRAVITY = 9.81;
/** Of its speed along the ground, what the jet leaves it, and each jump. */
const KEEPS = 0.75;
const JUMPS_KEEP = 0.45;
/** What it is thrown up and aside by, metres a second. */
const THROWN = 4;
const TURNS = 9;
/** A leg that lies there is as thick as this. */
const LIES_METERS = 0.35;
/** After this it is too far behind to be seen. */
const FLIES_SECONDS = 25;
/** Nothing is drawn of a bone as small as this. */
const GONE = 1e-4;

const jetMatrix = new Matrix4();
const matrix = new Matrix4();
const matrixScale = new Vector3();
const turn = new Quaternion();
const ONE = new Vector3(1, 1, 1);
const gone = new Vector3(GONE, GONE, GONE);

/**
 * A leg with its wheel, which tumbles over the ground behind its jet once it has
 * broken off. It stays the bone that it was in the jet's model, and is only drawn
 * somewhere else.
 */
export class LostLeg {
  protected readonly _bone: Object3D;
  /** Where it hangs, in what carries it */
  protected readonly _home = new Matrix4();
  /** From the jet to what carries it, which never moves */
  protected readonly _carrier = new Matrix4();
  protected readonly _position = new Vector3();
  protected readonly _velocity = new Vector3();
  protected readonly _attitude = new Quaternion();
  protected readonly _axis = new Vector3();
  protected _turns = 0;
  protected _seconds = 0;
  protected _isLost = false;

  /**
   * @param bone What the whole leg turns with
   * @param model Whose frame is the jet's
   */
  constructor(bone: Object3D, model: Object3D) {
    this._bone = bone;
    bone.updateMatrix();
    this._home.copy(bone.matrix);
    for (
      let node = bone.parent;
      node && node !== model.parent;
      node = node.parent
    ) {
      node.updateMatrix();
      this._carrier.premultiply(node.matrix);
    }
  }

  /**
   * @param seconds That went by for the jet, or none where it is another moment: what
   * is gone then has been so for long
   * @hot
   */
  follow(
    isLost: boolean,
    jet: ShownJet,
    groundHeight: GroundHeight,
    seconds: number,
  ): void {
    if (isLost !== this._isLost) {
      this._isLost = isLost;
      if (isLost) this._begin(jet, seconds > 0);
      else this._hang();
    }
    if (!isLost) return;

    this._seconds += seconds;
    if (this._seconds > FLIES_SECONDS) {
      this._bone.scale.copy(gone);

      return;
    }
    this._tumble(groundHeight, seconds);
    this._place(jet);
  }

  /** It is on its jet again. */
  protected _hang(): void {
    const { position, quaternion, scale } = this._bone;

    this._home.decompose(position, quaternion, scale);
  }

  protected _begin(
    { position, attitude, velocity }: ShownJet,
    isSeen: boolean,
  ): void {
    this._seconds = isSeen ? 0 : Infinity;
    jetMatrix
      .compose(position, attitude, ONE)
      .multiply(this._carrier)
      .multiply(this._home)
      .decompose(this._position, this._attitude, matrixScale);
    this._velocity.copy(velocity).multiplyScalar(KEEPS);
    this._velocity.x += eitherWay() * THROWN;
    this._velocity.y = THROWN * (0.5 + Math.random() / 2);
    this._velocity.z += eitherWay() * THROWN;
    this._axis.set(eitherWay(), eitherWay(), eitherWay()).normalize();
    this._turns = TURNS;
  }

  /** @hot */
  protected _tumble(groundHeight: GroundHeight, seconds: number): void {
    const { _position: position, _velocity: velocity } = this;

    velocity.y -= GRAVITY * seconds;
    position.addScaledVector(velocity, seconds);

    const lowest = groundHeight(position.x, position.z) + LIES_METERS;

    if (position.y < lowest) {
      position.y = lowest;
      velocity.multiplyScalar(MathUtils.lerp(JUMPS_KEEP, 1, KEEPS));
      velocity.y = Math.abs(velocity.y) * JUMPS_KEEP;
      if (velocity.y < 1) velocity.y = 0;
      this._turns *= KEEPS;
    }
    turn.setFromAxisAngle(this._axis, this._turns * seconds);
    this._attitude.premultiply(turn);
  }

  /** @hot */
  protected _place({ position, attitude }: ShownJet): void {
    jetMatrix.compose(position, attitude, ONE).multiply(this._carrier).invert();
    matrix.compose(this._position, this._attitude, ONE).premultiply(jetMatrix);
    matrix.decompose(
      this._bone.position,
      this._bone.quaternion,
      this._bone.scale,
    );
  }
}
