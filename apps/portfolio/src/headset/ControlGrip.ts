import {
  type Box3,
  MathUtils,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";
import { press, turnTo } from "@/jet/cockpit/actions";
import {
  knobShareAt,
  type Limits,
  nameControl,
  poseOf,
} from "@/jet/cockpit/controlPose";
import type { Control } from "@/jet/cockpit/controls";
import { pullOut } from "@/jet/cockpit/ejectPull";
import { dropControl, holdAt } from "@/jet/cockpit/heldControls";
import { touchBoxOf } from "@/jet/cockpit/joinControls";
import { hasBoard } from "@/jet/cockpit/boardOnScreen";
import { cockpitInReach } from "./cockpitInReach";
import type { HandSide } from "./SeatGrips";

/** So near to a control, a hand that closes takes it. */
const REACH_METERS = 0.03;
/** So near to its own lever, it takes that. */
const LEVER_METERS = 0.07;
/** A switch goes over this far past the middle of its way, and not before. */
const PAST_MIDDLE_SHARE = 0.05;
/** The handle fires so far up. */
const FIRED_SHARE = 0.9;
/** A wrist turns less far than a knob does. */
const KNOB_GAIN = 1.6;
/** Less than that and a knob is where it was. */
const LEAST_SHARE = 0.004;
/** Where along a switch it is held, from its hinge to its end. */
const HELD_SHARE = 0.8;

/** Where a hand is in the world: its finger's and its thumb's meeting place. */
export type Pincer = { pinch: Vector3; turn: Quaternion };

/** What has it, for the other to let go of nothing. */
type HeldBy = "grip" | "trigger";

const now = new Vector3();
const turned = new Quaternion();
const palm = new Vector3();

const degreesOf = ({ y, z }: Vector3): number =>
  MathUtils.radToDeg(Math.atan2(z, y));

/** From -180 to 180. */
const wrap = (degrees: number): number =>
  MathUtils.euclideanModulo(degrees + 180, 360) - 180;

/** Where a control is held, in its own frame: a switch by its far end. */
const holdPointOf = ({ kind }: Control, box: Box3, into: Vector3): Vector3 => {
  box.getCenter(into);
  if (kind === "knob" || kind === "handle") return into;

  const isAlongY = Math.abs(into.y) > Math.abs(into.z);
  const axis = isAlongY ? "y" : "z";

  into[axis] = (into[axis] < 0 ? box.min[axis] : box.max[axis]) * HELD_SHARE;

  return into;
};

/**
 * A hand that takes a switch, a guard, a lever, a knob or the handle, and moves
 * it as it moves itself. All of them turn about their hinge's x, or slide along
 * it. What that does is for `press` and `turnTo`, as for a mouse: a switch that
 * is refused springs back as it is let go of.
 */
export class ControlGrip {
  /** What it would take, or has */
  control: Control | null = null;
  protected _heldBy: HeldBy | null = null;
  protected _node: Object3D | null = null;
  protected readonly _limits: Limits = { min: 0, max: 0 };
  /** Where it is held, in its own frame */
  protected readonly _point = new Vector3();
  /** The same from its hinge, as it was taken */
  protected readonly _arm = new Vector3();
  /** Where the hand was then, in the hinge's frame, and how it was turned */
  protected readonly _from = new Vector3();
  protected readonly _takenTurn = new Quaternion();
  protected _value = 0;
  /** Whether it is past the middle, or the handle all the way up */
  protected _isOver = false;
  /** The knob's, as it was last told */
  protected _share = 0;

  get isHolding(): boolean {
    return this._heldBy !== null;
  }

  /** What it would take or has, in words. */
  get words(): string | null {
    return this.control && nameControl(this.control);
  }

  /**
   * Finds what the hand is at. A menu is on a screen, and nothing counts then.
   * @param origin The middle of the hand, in the world
   * @hot
   */
  seek(side: HandSide, { pinch }: Pincer, origin: Vector3): void {
    const aim = hasBoard() ? null : cockpitInReach();
    const lever = aim?.grips[side];
    const isAtLever =
      lever !== null &&
      lever !== undefined &&
      palm.setFromMatrixPosition(lever.matrixWorld).distanceTo(origin) <
        LEVER_METERS;

    this.control =
      aim && !isAtLever ? aim.nearestTo(pinch, REACH_METERS) : null;
  }

  /** @returns Whether there was something to take */
  take(by: HeldBy, { pinch, turn }: Pincer): boolean {
    const { control } = this;
    const node = control && cockpitInReach()?.nodeOf(control.id);
    const box = node && touchBoxOf(node);

    if (!control || !box || !node.parent) return false;

    const { min, max } = node.userData as Limits;

    this._heldBy = by;
    this._node = node;
    this._limits.min = min;
    this._limits.max = max;
    this._value = poseOf(control, this._limits) ?? 0;
    this._isOver = control.kind !== "handle" && this._value > (min + max) / 2;
    this._share = knobShareAt(this._value);
    node.updateMatrix();
    holdPointOf(control, box, this._point);
    this._arm.copy(this._point).applyMatrix4(node.matrix).sub(node.position);
    node.parent.worldToLocal(this._from.copy(pinch));
    this._turnIn(turn, this._takenTurn).invert();
    if (control.kind === "handle") this._value = min;

    return true;
  }

  /**
   * Has it go with the hand.
   * @returns Whether a switch went over
   * @hot
   */
  follow(hand: Pincer): boolean {
    const { control } = this;

    if (!control || !this.isHolding) return false;

    const value = MathUtils.clamp(
      this._valueFor(control, hand),
      this._limits.min,
      this._limits.max,
    );

    holdAt(control.id, value);
    if (control.kind === "knob") {
      this._turnKnob(control, knobShareAt(value));

      return false;
    }

    return control.kind === "handle"
      ? this._pull(value)
      : this._flick(control, value);
  }

  /** Where the hand has it, in the world. @hot */
  placeOf(into: Vector3): Vector3 {
    this._node!.updateWorldMatrix(true, false);

    return into.copy(this._point).applyMatrix4(this._node!.matrixWorld);
  }

  letGo(by?: HeldBy): void {
    if (!this.isHolding || (by && by !== this._heldBy)) return;

    if (this.control) dropControl(this.control.id);
    this._heldBy = null;
    this._node = null;
    this.control = null;
  }

  /** Is at nothing any more. */
  leave(): void {
    this.letGo();
    this.control = null;
  }

  /** @hot */
  protected _valueFor({ kind }: Control, { pinch, turn }: Pincer): number {
    if (kind === "knob") {
      const { x, w: real } = this._turnIn(turn, turned).multiply(
        this._takenTurn,
      );
      const degrees = wrap(MathUtils.radToDeg(2 * Math.atan2(x, real)));

      return this._value + degrees * KNOB_GAIN;
    }

    this._node!.parent!.worldToLocal(now.copy(pinch)).sub(this._from);
    if (kind === "handle") return this._value + now.x;

    return (
      this._value + wrap(degreesOf(now.add(this._arm)) - degreesOf(this._arm))
    );
  }

  /**
   * Presses it as the hand takes it past the middle, if it does not stand there
   * already. One that is refused falls back by itself, and is not tried again
   * before the hand was back too.
   * @hot
   */
  protected _flick(control: Control, value: number): boolean {
    const { min, max } = this._limits;
    const middle = (min + max) / 2;
    const slack = (max - min) * PAST_MIDDLE_SHARE;
    const wasOver = this._isOver;

    this._isOver = value > (wasOver ? middle - slack : middle + slack);
    if (this._isOver === wasOver) return false;

    const isOverAlready = (poseOf(control, this._limits) ?? value) > middle;

    if (isOverAlready !== this._isOver) press(control.id);

    return true;
  }

  /** Every turn of one may draw a screen again. @hot */
  protected _turnKnob(control: Control, share: number): void {
    if (Math.abs(share - this._share) < LEAST_SHARE) return;

    this._share = share;
    turnTo(control, share);
  }

  protected _pull(value: number): boolean {
    if (this._isOver || value < this._limits.max * FIRED_SHARE) return false;

    this._isOver = true;
    pullOut();

    return true;
  }

  /** How the hand is turned, in the hinge's frame. @hot */
  protected _turnIn(turn: Quaternion, into: Quaternion): Quaternion {
    return this._node!.parent!.getWorldQuaternion(into).invert().multiply(turn);
  }
}
