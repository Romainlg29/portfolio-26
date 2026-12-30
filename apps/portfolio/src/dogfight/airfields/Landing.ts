import type { GroundHeight } from "../combat/wreckOf";
import type { OwnJet } from "../flight/OwnJet";
import { brokenIn, hasBurst, hasLostLeg } from "./broken";
import { SKIDS } from "./skids";
import {
  type Foot,
  GEAR_LOCKED,
  isTouching,
  metersOver,
  TYRE_METERS,
  WHEELS,
} from "./wheels";

/** Higher than this nothing of a jet touches the ground. */
const NEAR_METERS = 6;
/** Slower than this a wheel comes down unnoticed. */
const LEAST_SINK = 0.25;
/** Off the ground for longer than the first, it has landed anew: until the
 * second it has only bounced. */
const LEAVES_AFTER_SECONDS = 0.15;
const BOUNCES_FOR_SECONDS = 5;
/** As fast as this over the ground, wheels rumble and skin grinds in full. */
const FULLY_SPEED = 70;
const GRINDS_FULLY_SPEED = 45;

type Flown = Pick<
  OwnJet,
  "position" | "attitude" | "velocity" | "rates" | "systems"
>;

/** Something that hits the ground, or breaks on it. */
export type Thump = Readonly<{
  kind: "wheel" | "skin" | "burst" | "leg";
  /** How fast it came down, metres a second */
  sinks: number;
  /** Where on the jet, metres to the right */
  aside: number;
}>;

const FEET: readonly Foot[] = [...WHEELS, ...SKIDS];

/**
 * How the visitor's jet comes down: each blow, how it bounces, and how it rolls or
 * slides after that. It only looks at where the jet is: the rules decide what breaks.
 */
export class Landing {
  /** The hardest that it came down this time, metres a second */
  sinks = 0;
  /** How often it has jumped up again */
  bounces = 0;
  /** Since it last touched the ground anew */
  sinceSeconds = Infinity;
  /** Whether something broke this time */
  isBroken = false;
  /** How loud its wheels roll, from 0 to 1 */
  rolls = 0;
  /** And how hard skin or a rim grinds on the ground */
  grinds = 0;

  protected readonly _groundHeight: GroundHeight;
  protected readonly _listeners = new Set<(thump: Thump) => void>();
  protected readonly _wasDown = FEET.map(() => false);
  protected readonly _sank = FEET.map(() => 0);
  protected _broken = 0;
  protected _sankBefore = 0;
  protected _offSeconds = Infinity;

  constructor(groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
  }

  /** Calls back for each blow. Returns how to stop. */
  onThump(listener: (thump: Thump) => void): () => void {
    this._listeners.add(listener);

    return () => void this._listeners.delete(listener);
  }

  /**
   * @param seconds That went by, or none where the jet is put somewhere at once
   * @hot
   */
  follow(jet: Flown, seconds: number): void {
    const { position } = jet;
    const height = position.y - this._groundHeight(position.x, position.z);
    const broken = brokenIn(jet.systems);

    const anew = broken & ~this._broken;

    this._broken = broken;
    this.sinceSeconds += seconds;
    this._offSeconds += seconds;
    this.rolls = 0;
    this.grinds = 0;
    if (height < NEAR_METERS) this._touch(jet, seconds > 0);
    else this._wasDown.fill(false);
    if (seconds > 0 && anew !== 0) this._break(anew);
    this._sankBefore = -jet.velocity.y;
  }

  /** @hot */
  protected _touch(jet: Flown, isFelt: boolean): void {
    const speed = jet.velocity.length();
    let isDown = false;

    for (let index = 0; index < FEET.length; index += 1) {
      const isHere = this._isDown(jet, index);
      const { foot } = FEET[index]!;
      const sinks =
        jet.rates.x * foot.z + jet.rates.y * foot.x - jet.velocity.y;

      if (isHere) {
        isDown = true;
        this._drag(index, speed);
        if (isFelt && this._wasDown[index] === false) {
          this._thump(index, Math.max(sinks, this._sank[index]!));
        }
      }
      this._wasDown[index] = isHere;
      this._sank[index] = sinks;
    }
    if (isDown) this._land(isFelt, -jet.velocity.y);
  }

  /** @hot */
  protected _isDown(jet: Flown, index: number): boolean {
    const foot = FEET[index]!;
    let sunk = 0;

    if (index < WHEELS.length) {
      if (jet.systems.gear < GEAR_LOCKED || hasLostLeg(this._broken, index)) {
        return false;
      }
      if (hasBurst(this._broken, index)) sunk = TYRE_METERS;
    }

    return isTouching(foot, metersOver(foot, jet, this._groundHeight) + sunk);
  }

  /** @hot */
  protected _drag(index: number, speed: number): void {
    const isRolling = index < WHEELS.length && !hasBurst(this._broken, index);

    if (isRolling) this.rolls = Math.min(speed / FULLY_SPEED, 1);
    else this.grinds = Math.min(speed / GRINDS_FULLY_SPEED, 1);
  }

  /** It is on the ground: for the first time, again, or still. */
  protected _land(isFelt: boolean, sinks: number): void {
    const wasOff = this._offSeconds;

    this._offSeconds = 0;
    if (!isFelt || wasOff < LEAVES_AFTER_SECONDS) return;

    const isBounce = wasOff < BOUNCES_FOR_SECONDS;
    const hard = Math.max(sinks, this._sankBefore);

    this.bounces = isBounce ? this.bounces + 1 : 0;
    this.sinks = isBounce ? Math.max(this.sinks, hard) : hard;
    this.isBroken = isBounce && this.isBroken;
    this.sinceSeconds = 0;
  }

  protected _thump(index: number, sinks: number): void {
    if (sinks < LEAST_SINK) return;

    this._tell({
      kind: index < WHEELS.length ? "wheel" : "skin",
      sinks,
      aside: FEET[index]!.foot.x,
    });
  }

  /** What is gone now, and was not before. */
  protected _break(anew: number): void {
    this.isBroken = true;
    for (let index = 0; index < WHEELS.length; index += 1) {
      const isLeg = hasLostLeg(anew, index);

      if (!isLeg && !hasBurst(anew, index)) continue;

      this._tell({
        kind: isLeg ? "leg" : "burst",
        sinks: this._sankBefore,
        aside: WHEELS[index]!.foot.x,
      });
    }
  }

  protected _tell(thump: Thump): void {
    for (const listener of this._listeners) listener(thump);
  }
}

const FEET_PER_MINUTE = 196.85;
/** Up to how fast each is, metres a second. */
const GRADES = [
  [1, "SMOOTH"],
  [2, "GOOD"],
  [3.5, "FIRM"],
  [Infinity, "HARD"],
] as const;

/** What a pilot is told of a landing. */
export const landingWords = ({
  sinks,
  bounces,
  isBroken,
}: Pick<Landing, "sinks" | "bounces" | "isBroken">): string => {
  const down = Math.max(sinks, 0);
  const grade = isBroken
    ? "TOO HARD"
    : GRADES.find(([most]) => down < most)![1];
  const feet = Math.round((down * FEET_PER_MINUTE) / 10) * 10;
  const again = bounces > 0 ? `  BOUNCED ${bounces}` : "";

  return `TOUCHDOWN ${feet} FT/MIN  ${grade}${again}`;
};
