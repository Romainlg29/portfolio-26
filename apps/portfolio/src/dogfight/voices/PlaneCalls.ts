import { Vector3 } from "three";
import { countLeft } from "@/jet/hardpoints";
import type { Combat } from "../combat/Combat";
import { isFireHeld } from "../combat/isFireHeld";
import { cautionsAboard } from "../hud/cautions";
import { launchOf } from "../hud/launchZone";
import { readSituation, readWarning } from "../hud/readSituation";
import type { FightEvent, View } from "../net/messages";
import { lineOfCaution, PLANE, type PlaneLine } from "./lines";

/**
 * What asks for something at once, by how its words begin, and how soon it is said again
 * while it lasts. The gear's speed comes before the gear, whose word is the same.
 */
const WARNINGS = [
  { starts: "MISSILE", line: PLANE.missile, everySeconds: 5 },
  { starts: "GEAR OVERSPEED", line: PLANE.gearOverspeed, everySeconds: 5 },
  { starts: "GEAR", line: PLANE.gearForgotten, everySeconds: 3 },
  { starts: "SINK RATE", line: PLANE.sinkRate, everySeconds: 2 },
  { starts: "PULL UP", line: PLANE.pullUp, everySeconds: 2.4 },
  { starts: "OVERSPEED", line: PLANE.overspeed, everySeconds: 4 },
  { starts: "BAY OVERSPEED", line: PLANE.bayOverspeed, everySeconds: 5 },
  { starts: "TURN BACK", line: PLANE.turnBack, everySeconds: 6 },
  { starts: "TRACKED", line: PLANE.tracked, everySeconds: 25 },
] as const;

const SECONDS_BETWEEN_SHOTS = 8;

/** What the plane has to say of a moment. */
export type Calls = {
  /** Said over all else, or null */
  urgent: PlaneLine | null;
  /** Said once there is room */
  others: readonly PlaneLine[];
};

type Stock = { gun: number; missiles: number; flares: number; chaff: number };

const EMPTY = {
  gun: PLANE.gunEmpty,
  missiles: PLANE.missilesOut,
  flares: PLANE.flaresOut,
  chaff: PLANE.chaffOut,
} as const satisfies Readonly<Record<keyof Stock, PlaneLine>>;

const stockOf = ({ you }: View): Stock => ({
  gun: you.rounds,
  missiles:
    countLeft(you.stores, "aam_long_range") +
    countLeft(you.stores, "aam_short_range"),
  flares: you.decoys,
  chaff: you.chaff,
});

const nose = new Vector3();

/** Whether the display blinks SHOOT. */
const isShot = (combat: Combat, view: View): boolean => {
  const { you } = view;

  if (you.lock < 1 || isFireHeld(view)) return false;
  if (countLeft(you.stores, you.weapon) === 0) return false;

  const { target } = readSituation(combat, view);

  if (!target || target.ageSeconds >= 1) return false;

  nose.set(0, 0, -1).applyQuaternion(combat.own.attitude);

  const { cue } = launchOf(
    you.weapon,
    { ...target, reach: combat.launchReach.current },
    nose.angleTo(target.towards),
  );

  return cue === "SHOOT";
};

/** Says in words what the display shows, for whom has no eyes left for it. */
export class PlaneCalls {
  protected readonly _saidAt = new Map<PlaneLine, number>();
  protected readonly _told = new Set<PlaneLine>();
  /** The pilot's own missiles in the air */
  protected readonly _launched = new Set<number>();
  protected _heard: PlaneLine[] = [];
  protected _stock: Stock | null = null;
  protected _seconds = 0;
  protected _wasShot = false;
  protected _wasLimiterOff = false;
  protected _wasServiced = false;

  reset(): void {
    this._saidAt.clear();
    this._told.clear();
    this._launched.clear();
    this._heard = [];
    this._stock = null;
    this._wasShot = false;
    this._wasLimiterOff = false;
    this._wasServiced = false;
  }

  /** Takes in something that happened. */
  hear(event: FightEvent, { side }: Pick<Combat, "side">): void {
    if (event.type === "launched" && event.by === side) {
      this._launched.add(event.missile);
    }
    if (event.type === "missileEnded" && this._launched.delete(event.missile)) {
      this._heard.push(event.hasHit ? PLANE.hit : PLANE.missed);
    }
  }

  /** Goes on by a moment, and returns what there is to say. */
  advance(combat: Combat, seconds: number): Calls {
    const { view } = combat;

    this._seconds += seconds;
    if (view?.phase !== "live") {
      // The last missile may have ended the fight
      const others = this._heard;

      this.reset();

      return { urgent: null, others };
    }

    const others = [
      ...this._heard,
      ...this._serviced(view),
      ...this._newCautions(view),
      ...this._emptied(view),
      ...this._limiter(combat),
      ...this._shot(combat, view),
    ];

    this._heard = [];

    return { urgent: this._warning(combat), others };
  }

  /** Whether it is time for a line that must not be said all the time. */
  protected _isDue(line: PlaneLine, everySeconds: number): boolean {
    if (this._seconds - (this._saidAt.get(line) ?? -Infinity) < everySeconds) {
      return false;
    }

    this._saidAt.set(line, this._seconds);

    return true;
  }

  protected _warning(combat: Combat): PlaneLine | null {
    const words = readWarning(combat)?.words;
    const warning = WARNINGS.find(
      ({ starts }) => words?.startsWith(starts) === true,
    );

    return warning && this._isDue(warning.line, warning.everySeconds)
      ? warning.line
      : null;
  }

  /** A crew is done with the jet. What it has repaired can break anew, and is told again. */
  protected _serviced(view: View): readonly PlaneLine[] {
    const { serviceSeconds } = view.you;
    const isDone = this._wasServiced && serviceSeconds === 0;

    this._wasServiced = serviceSeconds !== null && serviceSeconds > 0;
    if (!isDone) return [];

    const lit = new Set(cautionsAboard(view).map((row) => lineOfCaution(row)));

    for (const line of this._told) if (!lit.has(line)) this._told.delete(line);

    return [PLANE.serviced];
  }

  /** What comes and goes is not told again. */
  protected _newCautions(view: View): readonly PlaneLine[] {
    const lines: PlaneLine[] = [];

    for (const light of cautionsAboard(view)) {
      const line = lineOfCaution(light);

      if (line === null || this._told.has(line)) continue;

      this._told.add(line);
      lines.push(line);
    }

    return lines;
  }

  protected _emptied(view: View): readonly PlaneLine[] {
    const before = this._stock;
    const stock = stockOf(view);

    this._stock = stock;
    if (!before) return [];

    return (Object.keys(EMPTY) as (keyof Stock)[])
      .filter((kind) => before[kind] > 0 && stock[kind] === 0)
      .map((kind) => EMPTY[kind]);
  }

  protected _limiter({ input }: Combat): readonly PlaneLine[] {
    const { isLimiterOff } = input.controls;
    const isNew = isLimiterOff && !this._wasLimiterOff;

    this._wasLimiterOff = isLimiterOff;

    return isNew ? [PLANE.limiterOff] : [];
  }

  protected _shot(combat: Combat, view: View): readonly PlaneLine[] {
    const isNow = isShot(combat, view);
    const isNew = isNow && !this._wasShot;

    this._wasShot = isNow;

    return isNew && this._isDue(PLANE.shoot, SECONDS_BETWEEN_SHOTS)
      ? [PLANE.shoot]
      : [];
  }
}
