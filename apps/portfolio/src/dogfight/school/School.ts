import { isLesson, type LessonId } from "@/deck/lessons";
import { keepDaily } from "@/deck/useDaily";
import { keepRecord, readRank } from "@/deck/useRecords";
import type { Combat } from "../combat/Combat";
import { isBotFight, useDogfight } from "../combat/useDogfight";
import type { Rules } from "../flight/Rules";
import type { Ended } from "../net/messages";
import { Coach } from "./coach/Coach";
import type { DayCourse } from "./flownLesson";
import { Ghost } from "./ghosts/Ghost";
import { Instructor } from "./instructor/Instructor";
import { LessonRun } from "./LessonRun";
import { Moment } from "./Moment";
import { useAids } from "./useAids";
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
  /** Who flies along, and who shows how it is done */
  readonly ghost: Ghost;
  readonly instructor: Instructor;
  /** Who has a word to say in a fight against a bot */
  readonly coach = new Coach();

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
    this.ghost = new Ghost(this._groundHeight);
    this.instructor = new Instructor(combat, this.moment);
    this._stopHearing = combat.onEvent((event, { side }) => {
      if (this.run) this.moment.hear(event, side);
    });
  }

  /** Calls back for all that is to be heard. Returns how to stop. */
  onChime(listener: (chime: Chime) => void): () => void {
    this._listeners.add(listener);

    return () => void this._listeners.delete(listener);
  }

  /**
   * @param flown A lesson, or the challenge of a day. None for a fight that is neither
   * @param isShown Whether the instructor flies it at first
   */
  begin(flown: LessonId | DayCourse | null, isShown = false): void {
    this.instructor.give();
    this.moment.reset();
    this.coach.reset();
    useSchool.setState({ result: null, day: null });
    this.run =
      flown === null
        ? null
        : new LessonRun(flown, this._groundHeight, {
            onMove: () => this._ring("move"),
            onGoal: ({ grade, seconds }) => {
              this.ghost.finish(this.run!.marks.length - 1, seconds);
              this._ring(grade === "PERFECT" ? "perfect" : "goal");
            },
            onPass: () => this._ring("pass"),
          });
    this.ghost.begin(this.run);
    if (isShown) this.show();
  }

  /** Has the instructor fly on, until the pilot takes the stick. */
  show(): void {
    if (this.run) this.instructor.take(this.run);
  }

  /** Goes on by a frame, after the fight has. */
  advance(seconds: number): void {
    const { run, moment, _combat: combat } = this;
    const state = useDogfight.getState();

    if (seconds === 0 || combat.view?.phase !== "live") return;
    if (state.stage !== "fight") return;

    if (isBotFight(state)) this._coach(seconds);
    if (!run) return;

    moment.read(combat, this._groundHeight);
    this.ghost.advance(moment, combat.own.attitude);
    run.advance(moment, seconds);
    if (run.isOver) this._leave();
  }

  /** The flight has ended, by whatever end. */
  end({ score, ending }: Ended): void {
    const { run } = this;

    this.coach.reset();
    if (!run) return;

    // While the run is still on, as a win finishes its goal like any other
    if (score === "won" && ending !== "forfeited") run.win();
    this.run = null;
    this.instructor.give();
    this.ghost.begin(null);

    if (run.day === null) this._keepLesson(run);
    else this._keepDay(run, run.day);
  }

  dispose(): void {
    this.instructor.give();
    this._stopHearing();
    this._listeners.clear();
  }

  /** @hot */
  protected _coach(seconds: number): void {
    const { coach, moment } = this;

    if (!useAids.getState().isCoached) {
      coach.hush();

      return;
    }

    moment.read(this._combat, this._groundHeight);
    coach.advance(moment, seconds);
  }

  protected _keepDay({ isPassed, allSeconds }: LessonRun, day: number): void {
    useSchool.setState({
      day: {
        day,
        isPassed,
        seconds: allSeconds,
        isBest: isPassed && keepDaily(day, allSeconds),
        standing: null,
      },
    });
  }

  protected _keepLesson(run: LessonRun): void {
    const { id: lesson, isPassed, isAssisted, points, marks } = run;

    if (!isLesson(lesson)) return;

    const counts = isPassed && !isAssisted;
    const stars = counts ? run.stars : 0;
    const before = readRank();
    const isBest = counts && keepRecord(lesson, { points, stars });
    const after = readRank();

    useSchool.setState({
      result: {
        lesson,
        isPassed,
        isAssisted,
        points,
        stars,
        marks,
        isBest,
        promotion: after.name === before.name ? null : after,
      },
    });
  }

  protected _ring(chime: Chime): void {
    for (const listener of this._listeners) listener(chime);
  }
}
