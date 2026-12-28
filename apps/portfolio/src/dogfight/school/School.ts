import type { LessonId } from "@/deck/lessons";
import { keepRecord, readRank } from "@/deck/useRecords";
import type { Combat } from "../combat/Combat";
import { useDogfight } from "../combat/useDogfight";
import type { Rules } from "../flight/Rules";
import type { Ended } from "../net/messages";
import { LessonRun } from "./LessonRun";
import { Moment } from "./Moment";
import { useSchool } from "./useSchool";

/** What a lesson has to say to the ears. */
export type Chime = "move" | "goal" | "perfect" | "pass";

/**
 * The instructor: sees how the visitor flies a lesson, says what comes next, and
 * keeps the best of it. The fight below knows nothing of it.
 */
export class School {
  /** The lesson that is flown, or null in any other fight */
  run: LessonRun | null = null;
  readonly moment = new Moment();

  protected readonly _combat: Combat;
  protected readonly _groundHeight: (x: number, z: number) => number;
  protected readonly _leave: () => void;
  protected readonly _listeners = new Set<(chime: Chime) => void>();
  protected readonly _stopHearing: () => void;

  /** @param leave Ends the flight, once a lesson is over */
  constructor(combat: Combat, rules: Rules, leave: () => void) {
    this._combat = combat;
    this._groundHeight = (x, z) => rules.groundHeight(x, z);
    this._leave = leave;
    this._stopHearing = combat.onEvent((event, { side }) => {
      if (this.run) this.moment.hear(event, side);
    });
  }

  /** Calls back for all that is to be heard. Returns how to stop. */
  onChime(listener: (chime: Chime) => void): () => void {
    this._listeners.add(listener);

    return () => void this._listeners.delete(listener);
  }

  /** @param lesson None for a fight that is none */
  begin(lesson: LessonId | null): void {
    this.moment.reset();
    useSchool.setState({ result: null });
    this.run =
      lesson === null
        ? null
        : new LessonRun(lesson, this._groundHeight, {
            onMove: () => this._ring("move"),
            onGoal: ({ grade }) =>
              this._ring(grade === "PERFECT" ? "perfect" : "goal"),
            onPass: () => this._ring("pass"),
          });
  }

  /** Goes on by a frame, after the fight has. */
  advance(seconds: number): void {
    const { run, moment, _combat: combat } = this;

    if (!run || seconds === 0 || combat.view?.phase !== "live") return;
    if (useDogfight.getState().stage !== "fight") return;

    moment.read(combat, this._groundHeight);
    run.advance(moment, seconds);
    if (run.isOver) this._leave();
  }

  /** The flight has ended, by whatever end. */
  end({ score, ending }: Ended): void {
    const { run } = this;

    if (!run) return;

    this.run = null;
    if (score === "won" && ending !== "forfeited") run.win();

    const { id: lesson, isPassed, points, marks } = run;
    const stars = isPassed ? run.stars : 0;
    const before = readRank();
    const isBest = isPassed && keepRecord(lesson, { points, stars });
    const after = readRank();

    useSchool.setState({
      result: {
        lesson,
        isPassed,
        points,
        stars,
        marks,
        isBest,
        promotion: after.name === before.name ? null : after,
      },
    });
  }

  dispose(): void {
    this._stopHearing();
    this._listeners.clear();
  }

  protected _ring(chime: Chime): void {
    for (const listener of this._listeners) listener(chime);
  }
}
