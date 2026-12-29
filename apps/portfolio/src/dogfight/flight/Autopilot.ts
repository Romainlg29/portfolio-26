import { Vector3 } from "three";
import type { PilotInput } from "../input/PilotInput";
import type { OwnJet } from "./OwnJet";

/** How far a stick is moved by who wants the jet back. */
const TAKES_OVER = 0.2;
/** The most it banks to come back to its heading: some 35 degrees. */
const MOST_BANK = 0.6;
const BANK_A_RADIAN = 1.8;
const ROLL_GAIN = 1.4;
const ROLL_DAMPING = 0.35;
/** The climb it asks for by each metre that it is off, and the most of it. */
const CLIMB_A_METER = 0.12;
const MOST_CLIMB = 40;
/** What it pulls for each metre a second that it climbs otherwise. */
const PULL = 0.012;
const MOST_PULL = 0.35;

const right = new Vector3();
const up = new Vector3();

const clamp = (value: number, most: number): number =>
  Math.min(Math.max(value, -most), most);

const headingOf = ({ velocity }: Pick<OwnJet, "velocity">): number =>
  Math.atan2(velocity.x, -velocity.z);

type Held = Pick<OwnJet, "attitude" | "position" | "velocity" | "rates">;

/**
 * Holds the heading and the height it was turned on at, and brings the wings
 * level first. The lever stays the pilot's, and a push of the stick is enough
 * to have the jet back.
 */
export class Autopilot {
  protected _course: { heading: number; meters: number } | null = null;

  get isOn(): boolean {
    return this._course !== null;
  }

  hold(jet: Held): void {
    this._course = { heading: headingOf(jet), meters: jet.position.y };
  }

  letGo(): void {
    this._course = null;
  }

  /**
   * Puts in what keeps the jet on its course, in place of the hands.
   * @hot
   */
  steer(jet: Held, { demand, controls }: PilotInput): void {
    const { _course: course } = this;

    if (!course) return;
    if (Math.max(Math.abs(demand.pitch), Math.abs(demand.roll)) > TAKES_OVER) {
      this.letGo();

      return;
    }

    const { attitude, velocity, position, rates } = jet;

    right.set(1, 0, 0).applyQuaternion(attitude);
    up.set(0, 1, 0).applyQuaternion(attitude);

    const bank = Math.atan2(-right.y, up.y);
    const off = course.heading - headingOf(jet);
    const aside = Math.atan2(Math.sin(off), Math.cos(off));
    const wanted = clamp(aside * BANK_A_RADIAN, MOST_BANK);
    const climb = clamp(
      (course.meters - position.y) * CLIMB_A_METER,
      MOST_CLIMB,
    );
    const lift = Math.max(up.y, 0);

    controls.roll = clamp(
      (wanted - bank) * ROLL_GAIN - rates.y * ROLL_DAMPING,
      1,
    );
    controls.pitch = clamp((climb - velocity.y) * PULL * lift, MOST_PULL);
  }
}
