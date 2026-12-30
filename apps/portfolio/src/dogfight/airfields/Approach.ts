import { MathUtils, Vector3 } from "three";
import type { GroundHeight } from "../combat/wreckOf";
import type { OwnJet } from "../flight/OwnJet";
import { type Airfield, readAirfields, type RunwayEnd } from "./airfields";
import { GEAR_LOCKED, isTouching, metersOver, WHEELS } from "./wheels";

/** How far past its end a runway is touched. */
const TOUCHES_AFTER_METERS = 300;
/** From here on the end that is flown to stays the same. */
const CHOSEN_FROM_METERS = 3000;
/** Farther or higher than this nobody is landing. */
const LANDS_WITHIN_METERS = 15_000;
const LANDS_UNDER_METERS = 1500;
/** Legs that are out at least so far are meant to land on. */
const GEAR_WANTED = 0.5;
/** What the legs bear is a third more than this, straight down. */
const SINKS_TOO_FAST = 5;
const SINKS_UNDER_METERS = 60;
/** As slow, low and near as this without wheels, they were forgotten. */
const FORGETS_GEAR_UNDER = 120;
const FORGETS_GEAR_METERS = 120;
const FORGETS_GEAR_WITHIN_METERS = 4000;

type Flown = Pick<OwnJet, "position" | "attitude" | "velocity" | "systems">;

const middleOf = (from: number, to: number): number => (from + to) / 2;

/** @hot */
const longOf = (east: number, south: number): number =>
  Math.sqrt(east * east + south * south);

/** The nearest airfield, and how the visitor's jet comes to it. */
export class Approach {
  readonly airfields: readonly Airfield[];
  /** Null only where there are none */
  airfield: Airfield | null = null;
  /** Where its runway begins, for a jet that comes from here */
  end: RunwayEnd | null = null;
  /** From the jet to where its wheels should touch */
  readonly towards = new Vector3();
  /** The same over the ground */
  meters = Infinity;
  isOnWheels = false;

  protected readonly _groundHeight: GroundHeight;
  protected _height = 0;
  protected _sinks = 0;
  protected _speed = 0;
  protected _gear = 0;

  constructor(airfields: readonly Airfield[], groundHeight: GroundHeight) {
    this.airfields = airfields;
    this._groundHeight = groundHeight;
  }

  /** How steep the way down to the runway is. */
  get glideDegrees(): number {
    return MathUtils.radToDeg(Math.atan2(-this.towards.y, this.meters));
  }

  /** Whether the ground that comes up is where the pilot wants to be. */
  get isLanding(): boolean {
    return this.isOnWheels || (this._gear >= GEAR_WANTED && this._isNear(1));
  }

  /** Whether a jet without its wheels is on its way up from the runway. */
  get isLeaving(): boolean {
    return this._sinks <= 0 && this._isNear(0.5);
  }

  get isSinkingTooFast(): boolean {
    return (
      !this.isOnWheels &&
      this._sinks > SINKS_TOO_FAST &&
      this._height < Math.min(this._sinks * 6, SINKS_UNDER_METERS)
    );
  }

  get isGearForgotten(): boolean {
    return (
      this._gear < GEAR_WANTED &&
      this._sinks > 0 &&
      this._speed < FORGETS_GEAR_UNDER &&
      this._height < FORGETS_GEAR_METERS &&
      this.meters < FORGETS_GEAR_WITHIN_METERS
    );
  }

  /** @hot */
  follow(jet: Flown): void {
    const { position, velocity, systems } = jet;

    this._choose(position);
    this._height =
      position.y - Math.max(this._groundHeight(position.x, position.z), 0);
    this._sinks = -velocity.y;
    this._speed = velocity.length();
    this._gear = systems.gear;
    this.isOnWheels = systems.gear >= GEAR_LOCKED && this._touches(jet);
  }

  /** @hot */
  protected _isNear(share: number): boolean {
    return (
      this.meters < LANDS_WITHIN_METERS * share &&
      -this.towards.y < LANDS_UNDER_METERS * share
    );
  }

  /** @hot */
  protected _touches(jet: Flown): boolean {
    // Its height first: nearly always that is all there is to ask
    if (this._height > 6) return false;

    for (const wheel of WHEELS) {
      if (isTouching(wheel, metersOver(wheel, jet, this._groundHeight))) {
        return true;
      }
    }

    return false;
  }

  /** @hot */
  protected _choose({ x, y, z }: Vector3): void {
    let least = Infinity;
    let nearest: Airfield | null = null;

    for (const airfield of this.airfields) {
      const from = airfield.ends[0];
      const to = airfield.ends[1];
      const meters = longOf(
        middleOf(from.east, to.east) - x,
        middleOf(from.south, to.south) - z,
      );

      if (meters < least) {
        least = meters;
        nearest = airfield;
      }
    }
    if (!nearest) return;

    const one = nearest.ends[0];
    const other = nearest.ends[1];

    if (nearest !== this.airfield || least > CHOSEN_FROM_METERS) {
      const isOne =
        longOf(one.east - x, one.south - z) <
        longOf(other.east - x, other.south - z);

      this.end = isOne ? one : other;
    }
    this.airfield = nearest;

    const from = this.end!;
    const to = from === one ? other : one;
    const share =
      TOUCHES_AFTER_METERS / longOf(to.east - from.east, to.south - from.south);

    this.towards.set(
      MathUtils.lerp(from.east, to.east, share) - x,
      MathUtils.lerp(from.heightMeters, to.heightMeters, share) - y,
      MathUtils.lerp(from.south, to.south, share) - z,
    );
    this.meters = longOf(this.towards.x, this.towards.z);
  }
}

export const createApproach = (
  rules: Parameters<typeof readAirfields>[0] & { groundHeight: GroundHeight },
): Approach =>
  new Approach(readAirfields(rules), (x, z) => rules.groundHeight(x, z));
