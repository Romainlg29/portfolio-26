import { isLesson } from "@/deck/lessons";
import type { Combat } from "../../combat/Combat";
import type { Demand } from "../../input/PilotInput";
import type { LessonRun } from "../LessonRun";
import type { Moment } from "../Moment";
import { instructors } from "./instructors";
import type { Flier } from "./steering";

/** How far a stick is moved by who wants the jet back. */
const TAKES_OVER = 0.5;

const teacherOf = ({ id }: LessonRun): Flier | undefined =>
  isLesson(id) ? instructors[id] : undefined;

/** Shows how a lesson is flown, until the pilot takes the stick. */
export class Instructor {
  protected readonly _combat: Combat;
  protected readonly _moment: Moment;
  protected _run: LessonRun | null = null;
  /** Whether the pilot's hand has left the stick since */
  protected _isAlone = false;

  constructor(combat: Combat, moment: Moment) {
    this._combat = combat;
    this._moment = moment;
  }

  get isFlying(): boolean {
    return this._run !== null;
  }

  /** Takes the stick. What is flown from here on brings the pilot no stars. */
  take(run: LessonRun): void {
    if (!teacherOf(run)) return;

    run.isAssisted = true;
    this._run = run;
    this._isAlone = false;
    this._combat.input.copilot = (demand) => this._fly(demand);
  }

  /** Lets go of it, and leaves the lesson as it is. */
  give(): void {
    if (!this._run) return;

    this._run = null;
    this._combat.input.copilot = null;
    this._combat.input.controls.isLimiterOff = false;
  }

  protected _fly(demand: Demand): void {
    const { _run: run, _combat: combat, _moment: moment } = this;

    if (!run) return;

    const pulled = Math.max(Math.abs(demand.pitch), Math.abs(demand.roll));

    if (this._isAlone && pulled > TAKES_OVER) {
      this.give();

      return;
    }
    if (pulled < TAKES_OVER / 2) this._isAlone = true;

    Object.assign(demand, {
      pitch: 0,
      roll: 0,
      yaw: 0,
      lever: 0,
      isFiring: false,
    });
    combat.input.lever.share = null;
    teacherOf(run)?.({ combat, run, moment, demand });
  }
}
