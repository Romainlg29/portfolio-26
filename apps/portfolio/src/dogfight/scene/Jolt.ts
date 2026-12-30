import type { Vector3 } from "three";
import type { Tear } from "../combat/Tears";
import type { FightEvent } from "../net/messages";

type Hit = Extract<FightEvent, { type: "hit" }>;

type Shock = Readonly<{
  /** How far it throws the head at most */
  meters: number;
  seconds: number;
  /** How fast the airframe rings from it */
  hertz: number;
}>;

/** A round is small and sharp. A missile bursts near by, and heaves the jet. */
const ROUND: Shock = { meters: 0.012, seconds: 0.18, hertz: 16 };
const MISSILE: Shock = { meters: 0.06, seconds: 1, hertz: 6 };
/** A landing goes through the seat: by how fast the jet came down, metres a second. */
const LANDING: Shock = { meters: 0.05, seconds: 0.5, hertz: 5 };
const LANDS_FULLY_AT = 6;
/** A piece breaks away: a crack first, and the jet drops on that side. */
const TORN: Shock = { meters: 0.035, seconds: 0.6, hertz: 7 };
const WING_TORN: Shock = { meters: 0.08, seconds: 1.2, hertz: 4 };
/** Of the shock, what goes every way and not along it. */
const RATTLE = 0.35;

/** What throws the pilot's head about by a hit of this weapon. */
export const shockOf = (weapon: Hit["weapon"]): Shock =>
  weapon === "gun" ? ROUND : MISSILE;

const eitherWay = (): number => Math.random() * 2 - 1;

/** The last hit on the visitor's jet, as the pilot's head feels it. */
export class Jolt {
  protected _shock = ROUND;
  protected _secondsLeft = 0;
  /** Which way the head goes first, across the picture */
  protected _x = 0;
  protected _y = 1;

  /** How far the head is thrown at most just now. */
  get meters(): number {
    const share = this._secondsLeft / this._shock.seconds;

    return this._shock.meters * share * share;
  }

  settle(): void {
    this._secondsLeft = 0;
  }

  /** The jet is thrown away from where it is struck, so the head goes there. */
  take({ weapon, place }: Pick<Hit, "weapon" | "place">): void {
    const shock = shockOf(weapon);

    // A round does not end what a missile began
    if (shock.meters < this.meters) return;

    const [x, y] = place ?? [0, 0];
    const aside = Math.hypot(x, y);

    this._begin(shock, aside > 0 ? x / aside : 0, aside > 0 ? y / aside : 1);
  }

  /** The jet comes down on the ground, and the head goes on. */
  land(sinks: number): void {
    const share = Math.min(sinks / LANDS_FULLY_AT, 1);
    const shock = { ...LANDING, meters: LANDING.meters * share };

    if (shock.meters < this.meters) return;

    this._begin(shock, 0, -1);
  }

  /** Something breaks off, and that side of the jet gives way. */
  tear({ piece, aside }: Tear): void {
    const isWing = piece === "leftWing" || piece === "rightWing";
    const shock = isWing ? WING_TORN : TORN;

    if (shock.meters < this.meters) return;

    this._begin(shock, aside * Math.SQRT1_2, -Math.SQRT1_2);
  }

  protected _begin(shock: Shock, x: number, y: number): void {
    this._shock = shock;
    this._secondsLeft = shock.seconds;
    this._x = x;
    this._y = y;
  }

  /**
   * Goes on by a frame, and moves the eye.
   * @hot
   */
  shake(eye: Vector3, seconds: number): void {
    if (this._secondsLeft === 0) return;

    const { meters, _shock: shock } = this;
    const since = shock.seconds - this._secondsLeft;
    const swing = Math.cos(since * shock.hertz * Math.PI * 2);

    eye.x += (this._x * swing + eitherWay() * RATTLE) * meters;
    eye.y += (this._y * swing + eitherWay() * RATTLE) * meters;
    this._secondsLeft = Math.max(this._secondsLeft - seconds, 0);
  }
}
