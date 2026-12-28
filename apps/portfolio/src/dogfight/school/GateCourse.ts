import { Vector3 } from "three";
import type { Moment } from "./Moment";

const UP = new Vector3(0, 1, 0);
const HIGHEST_METERS = 9000;
/** A gate that was flown by so far comes back ahead of the jet. */
const MISSED_METERS = 700;
/** At how many places the ground between two gates is looked at. */
const WAY_SAMPLES = 8;
/** Of how high the gates are over it, how high the way between them is at least. */
const WAY_CLEARANCE = 0.6;
/** Straight ahead and level, so that the next try is an easier one. */
const AGAIN: GateStep = { ahead: 2000, right: 0, up: 0 };

/** Where a gate is from the one before, in metres, as the jet flies at first. */
export type GateStep = Readonly<{ ahead: number; right: number; up: number }>;

export type GatePlan = Readonly<{
  steps: readonly GateStep[];
  radiusMeters: number;
  /** Over the ground, at least */
  lowestMeters: number;
  /** Has each so high over the ground, whatever its step says */
  hugsGround?: boolean;
}>;

export type Gate = {
  readonly place: Vector3;
  /** The way through it, a unit vector */
  readonly way: Vector3;
};

const right = new Vector3();
const ahead = new Vector3();
const from = new Vector3();
const flown = new Vector3();
const toGate = new Vector3();

/** Rings in the sky, to be flown through one after the other. */
export class GateCourse {
  readonly gates: readonly Gate[];
  readonly radiusMeters: number;
  passed = 0;

  protected readonly _plan: GatePlan;
  protected readonly _groundHeight: (x: number, z: number) => number;
  protected readonly _before = new Vector3();

  constructor(
    plan: GatePlan,
    moment: Moment,
    groundHeight: (x: number, z: number) => number,
  ) {
    this._plan = plan;
    this._groundHeight = groundHeight;
    this.radiusMeters = plan.radiusMeters;
    this.gates = plan.steps.map(() => ({
      place: new Vector3(),
      way: new Vector3(),
    }));
    this._lay(moment);
    this._before.copy(moment.position);
  }

  /** The one to fly through now, or null once all are behind. */
  get next(): Gate | null {
    return this.gates[this.passed] ?? null;
  }

  /**
   * Follows the jet by a frame.
   * @returns How much of the course is flown, from 0 to 1
   */
  advance(moment: Moment): number {
    const gate = this.next;

    if (gate) {
      if (this._isThrough(gate, moment.position)) this.passed += 1;
      else if (this._isMissed(gate, moment)) this._lay(moment, AGAIN);
    }
    this._before.copy(moment.position);

    return this.passed / this.gates.length;
  }

  /** How low a gate can be, for a straight way there that clears what lies between. */
  protected _lowestAt({ x, z }: Vector3, over: number): number {
    let lowest = this._groundHeight(x, z) + over;

    for (let i = 1; i < WAY_SAMPLES; i += 1) {
      const share = i / WAY_SAMPLES;
      const ground = this._groundHeight(
        from.x + (x - from.x) * share,
        from.z + (z - from.z) * share,
      );
      const wanted = ground + over * WAY_CLEARANCE;

      // By how much the end has to rise for the way to be that high here
      lowest = Math.max(lowest, (wanted - from.y * (1 - share)) / share);
    }

    return lowest;
  }

  /** Whether the way flown since the last frame came near enough to its middle. */
  protected _isThrough({ place }: Gate, position: Vector3): boolean {
    flown.subVectors(position, this._before);
    toGate.subVectors(place, this._before);

    const share = Math.min(
      Math.max(toGate.dot(flown) / Math.max(flown.lengthSq(), 1e-6), 0),
      1,
    );

    return toGate.addScaledVector(flown, -share).length() <= this.radiusMeters;
  }

  protected _isMissed({ place }: Gate, { position, heading }: Moment): boolean {
    toGate.subVectors(place, position);

    return toGate.length() > MISSED_METERS && toGate.dot(heading) < 0;
  }

  /** Puts all that are left ahead of the jet, over the ground there. */
  protected _lay({ position, heading }: Moment, first?: GateStep): void {
    const { steps, lowestMeters, hugsGround = false } = this._plan;

    ahead.copy(heading).setY(0).normalize();
    right.crossVectors(ahead, UP).normalize();
    from.copy(position);
    for (let i = this.passed; i < steps.length; i += 1) {
      const step = (i === this.passed && first) || steps[i]!;
      const { place, way } = this.gates[i]!;

      place
        .copy(from)
        .addScaledVector(ahead, step.ahead)
        .addScaledVector(right, step.right);

      const lowest = this._lowestAt(place, lowestMeters);

      place.y = hugsGround
        ? lowest
        : Math.max(Math.min(place.y + step.up, HIGHEST_METERS), lowest);
      way.subVectors(place, from).normalize();
      from.copy(place);
    }
  }
}
