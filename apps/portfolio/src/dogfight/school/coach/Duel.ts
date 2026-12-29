import { Vector3 } from "three";
import type { Moment } from "../Moment";

/** How long it takes to believe a turn: a jet that only rocks its wings is in none. */
const SETTLES_SECONDS = 0.5;
/** A pass is over once so much time has gone by. */
const PASS_SECONDS = 9;
const PASS_METERS = 1500;
/** Both fly at each other if neither is farther off than this. */
const HEAD_ON_RADIANS = 0.8;

const toOwn = new Vector3();
const across = new Vector3();

/** The turn of a jet over the ground: above nothing to the left. */
class Turn {
  /** In radians a second */
  rate = 0;

  protected readonly _before = new Vector3();

  /** @hot */
  follow(velocity: Vector3, seconds: number): void {
    const before = this._before;

    if (before.lengthSq() > 0) {
      const turned = Math.atan2(
        across.crossVectors(before, velocity).y,
        before.x * velocity.x + before.z * velocity.z,
      );
      const share = 1 - Math.exp(-seconds / SETTLES_SECONDS);

      this.rate += (turned / seconds - this.rate) * share;
    }
    before.copy(velocity);
  }

  reset(): void {
    this.rate = 0;
    this._before.set(0, 0, 0);
  }
}

/** How two jets fly round each other, as a coach looks at it. */
export class Duel {
  meters = Infinity;
  /** How fast they come together, in metres a second */
  closing = 0;
  /** From this jet's nose to the other one */
  offNoseRadians = 0;
  /** From the other's tail to this jet: nothing is right behind it */
  offTailRadians = 0;
  /** From the way the other flies to this jet: nothing is a nose on this one */
  foeAimRadians = Math.PI;
  /** Since they flew past each other, or endless */
  sincePassSeconds = Infinity;
  readonly own = new Turn();
  readonly foe = new Turn();

  protected _wasHeadOn = false;

  /** @hot */
  read(moment: Moment, seconds: number): void {
    const { toFoe, foeVelocity, velocity, nose, hasFoe } = moment;

    this.sincePassSeconds += seconds;
    this.own.follow(velocity, seconds);
    if (!hasFoe) {
      // Where it comes back into sight is no turn of it
      this.foe.reset();
      this._wasHeadOn = false;

      return;
    }

    this.foe.follow(foeVelocity, seconds);
    this.meters = toFoe.length();
    toOwn.copy(toFoe).negate();
    this.closing =
      (velocity.dot(toFoe) - foeVelocity.dot(toFoe)) / Math.max(this.meters, 1);
    this.offNoseRadians = nose.angleTo(toFoe);
    this.offTailRadians = foeVelocity.angleTo(toFoe);
    this.foeAimRadians = foeVelocity.angleTo(toOwn);
    this._mindPass();
  }

  reset(): void {
    this.sincePassSeconds = Infinity;
    this._wasHeadOn = false;
    this.own.reset();
    this.foe.reset();
  }

  /** Whether they have just flown past each other. */
  get isMerged(): boolean {
    return this.sincePassSeconds < PASS_SECONDS;
  }

  /** @hot */
  protected _mindPass(): void {
    if (this._wasHeadOn && this.closing < 0) this.sincePassSeconds = 0;

    this._wasHeadOn =
      this.closing > 0 &&
      this.meters < PASS_METERS &&
      (this._wasHeadOn ||
        (this.offNoseRadians < HEAD_ON_RADIANS &&
          this.foeAimRadians < HEAD_ON_RADIANS));
  }
}
