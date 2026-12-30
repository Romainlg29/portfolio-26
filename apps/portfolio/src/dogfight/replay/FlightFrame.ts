import { type Broken, brokenIn } from "../airfields/broken";
import { SEATS, seatAt } from "../combat/seats";
import { ShownJet } from "../combat/ShownFight";
import type { Rules } from "../flight/Rules";
import {
  type FightEvent,
  recordedFrame,
  type Side,
  type Sky,
  type View,
} from "../net/messages";
import { createMissile, RecordedFrame } from "./Recording";

const STEPS_PER_SECOND = 60;
/** Farther than any jet comes in one frame: it is the next one in the playground. */
const LEAPS_METERS = 120;

type Seen = Pick<
  View["you"],
  | "position"
  | "velocity"
  | "attitude"
  | "surfaces"
  | "throttle"
  | "health"
  | "airframe"
  | "damage"
  | "isFiring"
  | "isBayOpen"
> & { systems: Pick<View["you"]["systems"], "engines" | "gear"> & Broken };

type Turns = ReturnType<typeof recordedFrame.parse>["turns"];

const writeJet = (
  jet: ShownJet,
  seen: Seen,
  wingStores: ShownJet["wingStores"],
): void => {
  jet.position.fromArray(seen.position);
  jet.velocity.fromArray(seen.velocity);
  jet.attitude.fromArray(seen.attitude);
  jet.surfaces.fromArray(seen.surfaces);
  jet.spool(seen.throttle, seen.systems.engines);
  jet.health = seen.health;
  jet.airframe = seen.airframe;
  jet.damage = seen.damage;
  jet.isFiring = seen.isFiring;
  jet.isBayOpen = seen.isBayOpen;
  jet.gear = seen.systems.gear;
  jet.broken = brokenIn(seen.systems);
  jet.wingStores = wingStores;
  jet.isSeen = true;
};

/** One moment of a recorded flight, read from the rules. */
export class FlightFrame extends RecordedFrame {
  step = 0;
  sky: Sky = "day";
  windSeed: number | null = null;
  events: readonly FightEvent[] = [];
  readonly jet3 = new ShownJet();
  readonly jet4 = new ShownJet();
  readonly jet5 = new ShownJet();
  readonly jet6 = new ShownJet();
  readonly jet7 = new ShownJet();
  readonly jet8 = new ShownJet();
  end: ReturnType<typeof recordedFrame.parse>["end"] = null;

  /**
   * Takes in a frame of the open recording.
   * @returns Whether there is such a frame
   */
  read(rules: Rules, index: number, side: Side): boolean {
    const { success, data } = recordedFrame.safeParse(
      rules.showFrame(index, side),
    );

    if (!success) return false;

    const { you, foe, others, fallen, missiles, step, sky, windSeed } =
      data.view;

    this.step = step;
    this.sky = sky;
    this.windSeed = windSeed;
    this.seconds = step / STEPS_PER_SECOND;
    this.events = data.events;
    this.end = data.end;
    for (const who of SEATS) this[who].isSeen = false;
    writeJet(this.own, you, you.stores);
    this.own.isSeen = fallen === null;
    if (foe) writeJet(this.foe, foe, foe.wingStores);
    for (const { id, ...jet } of others) {
      writeJet(this[seatAt(id, side)], jet, jet.wingStores);
    }
    this._takeTurns(data.turns, side);
    this._takeMissiles(missiles);

    return true;
  }

  /** One side is not told how hard and how fast the others turn: this is. */
  protected _takeTurns(turns: Turns, side: Side): void {
    for (const [place, { rates, loadFactor }] of turns.entries()) {
      const jet = this[seatAt(place, side)];

      jet.rates.fromArray(rates);
      jet.loadFactor = loadFactor;
    }
  }

  protected _takeMissiles(missiles: View["missiles"]): void {
    this.count = missiles.length;
    for (const [index, seen] of missiles.entries()) {
      const { id, kind, isBurning, position, velocity } = seen;
      const kept = (this.missiles[index] ??= createMissile());

      kept.id = id;
      kept.kind = kind;
      kept.isBurning = isBurning;
      kept.position.fromArray(position);
      kept.velocity.fromArray(velocity);
    }
  }
}

/** Whether it is the same jet in both, and not the next target. */
export const isSameJet = (before: ShownJet, after: ShownJet): boolean =>
  before.isSeen &&
  after.isSeen &&
  before.position.distanceTo(after.position) < LEAPS_METERS;
