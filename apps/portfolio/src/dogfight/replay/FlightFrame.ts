import type { ShownJet } from "../combat/ShownFight";
import type { Rules } from "../flight/Rules";
import {
  type FightEvent,
  type Side,
  type Sky,
  trainingReport,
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
>;

const writeJet = (
  jet: ShownJet,
  seen: Seen,
  wingStores: ShownJet["wingStores"],
): void => {
  jet.position.fromArray(seen.position);
  jet.velocity.fromArray(seen.velocity);
  jet.attitude.fromArray(seen.attitude);
  jet.surfaces.fromArray(seen.surfaces);
  jet.throttle = seen.throttle;
  jet.health = seen.health;
  jet.airframe = seen.airframe;
  jet.damage = seen.damage;
  jet.isFiring = seen.isFiring;
  jet.isBayOpen = seen.isBayOpen;
  jet.wingStores = wingStores;
  jet.isSeen = true;
};

/** One moment of a recorded flight, read from the rules. */
export class FlightFrame extends RecordedFrame {
  step = 0;
  sky: Sky = "day";
  windSeed: number | null = null;
  events: readonly FightEvent[] = [];
  /** Those of the missiles that the visitor launched */
  readonly ownMissiles = new Set<number>();
  end: ReturnType<typeof trainingReport.parse>["end"] = null;

  /**
   * Takes in a frame of the open recording.
   * @returns Whether there is such a frame
   */
  read(rules: Rules, index: number, side: Side): boolean {
    const { success, data } = trainingReport.safeParse(
      rules.showFrame(index, side),
    );

    if (!success) return false;

    const { you, foe, missiles, step, sky, windSeed } = data.view;

    this.step = step;
    this.sky = sky;
    this.windSeed = windSeed;
    this.seconds = step / STEPS_PER_SECOND;
    this.events = data.events;
    this.end = data.end;
    writeJet(this.own, you, you.stores);
    this.own.loadFactor = you.loadFactor;
    this.foe.isSeen = false;
    this.own.rates.fromArray(you.rates);
    if (foe) {
      writeJet(this.foe, foe, foe.wingStores);
      this._takeFoeLoad(rules, index, side);
    }
    this._takeMissiles(missiles);

    return true;
  }

  /** One side is not told how hard and how fast the other turns: the other is. */
  protected _takeFoeLoad(rules: Rules, index: number, side: Side): void {
    const { success, data } = trainingReport.safeParse(
      rules.showFrame(index, side === "one" ? "two" : "one"),
    );

    if (!success) return;

    this.foe.rates.fromArray(data.view.you.rates);
    this.foe.loadFactor = data.view.you.loadFactor;
  }

  protected _takeMissiles(missiles: View["missiles"]): void {
    this.count = missiles.length;
    this.ownMissiles.clear();
    for (const [
      index,
      { id, kind, isBurning, isYours, ...missile },
    ] of missiles.entries()) {
      const kept = (this.missiles[index] ??= createMissile());

      if (isYours) this.ownMissiles.add(id);
      kept.id = id;
      kept.kind = kind;
      kept.isBurning = isBurning;
      kept.position.fromArray(missile.position);
      kept.velocity.fromArray(missile.velocity);
    }
  }
}

/** Whether it is the same jet in both, and not the next target. */
export const isSameJet = (before: ShownJet, after: ShownJet): boolean =>
  before.isSeen &&
  after.isSeen &&
  before.position.distanceTo(after.position) < LEAPS_METERS;
