import type { LessonId } from "@/deck/lessons";
import { GateCourse } from "./GateCourse";
import type { Judge } from "./judges";
import type { Moment } from "./Moment";
import { type Grade, gradeOf, pointsOf, starsFor, timesOf } from "./scoring";
import {
  type DayCourse,
  type DayId,
  dayIdOf,
  type FlownLesson,
  type Goal,
  type Move,
} from "./flownLesson";
import { syllabus } from "./syllabus";

/** How long the praise for a goal stays before the eyes. */
export const PRAISE_SECONDS = 2.2;
/** And all of the lesson, before it ends. */
export const LANDING_SECONDS = 3.4;

/** How a goal went. */
export type Mark = {
  title: string;
  grade: Grade;
  points: number;
  seconds: number;
};

export type Praise = Mark & { times: number };

export type RunListener = {
  /** A move is done, and another one follows */
  onMove?: () => void;
  onGoal?: (mark: Mark) => void;
  /** All goals are flown */
  onPass?: () => void;
};

/** One lesson as it is flown: what is to be done now, and what it has brought. */
export class LessonRun {
  readonly id: LessonId | DayId;
  /** The day whose challenge it is, or null for a lesson of the school */
  readonly day: number | null;
  readonly lesson: FlownLesson;
  readonly marks: Mark[] = [];
  points = 0;
  /** Whether the instructor has flown some of it, which then counts for nothing */
  isAssisted = false;
  /** How many goals in a row were perfect */
  streak = 0;
  /** Into the goal that is on */
  seconds = 0;
  /** How much of the move is done, from 0 to 1 */
  share = 0;
  /** The rings that are flown through now, if there are any */
  course: GateCourse | null = null;
  /** What was done just now, for as long as it is praised */
  praise: Praise | null = null;
  praiseSeconds = 0;
  /** Since the last goal was flown */
  passedSeconds = 0;

  protected readonly _groundHeight: (x: number, z: number) => number;
  protected readonly _listener: RunListener;
  protected _judge: Judge | null = null;
  protected _move = 0;

  constructor(
    flown: LessonId | DayCourse,
    groundHeight: (x: number, z: number) => number,
    listener: RunListener = {},
  ) {
    const isLesson = typeof flown === "string";

    this.id = isLesson ? flown : dayIdOf(flown.day);
    this.day = isLesson ? null : flown.day;
    this.lesson = isLesson ? syllabus[flown] : flown.lesson;
    this._groundHeight = groundHeight;
    this._listener = listener;
  }

  get goals(): readonly Goal[] {
    return this.lesson.goals;
  }

  /** The one that is on, or null once all are flown. */
  get goal(): Goal | null {
    return this.goals[this.marks.length] ?? null;
  }

  get move(): Move | null {
    return this.goal?.moves[this._move] ?? null;
  }

  get isPassed(): boolean {
    return this.goal === null;
  }

  /** Whether the last praise was read, too, and the lesson can end. */
  get isOver(): boolean {
    return this.isPassed && this.passedSeconds >= LANDING_SECONDS;
  }

  /** Since the first goal began, up to the last one that was flown or is on. */
  get allSeconds(): number {
    return this.marks.reduce((sum, mark) => sum + mark.seconds, this.seconds);
  }

  get stars(): number {
    return starsFor(this.points, this.goals.length);
  }

  /** Goes on by a frame of the flight. */
  advance(moment: Moment, seconds: number): void {
    this.praiseSeconds = Math.max(this.praiseSeconds - seconds, 0);
    if (this.praiseSeconds === 0) this.praise = null;

    const { move } = this;

    if (!move) {
      this.passedSeconds += seconds;

      return;
    }

    this._judge ??= this._begin(move, moment);
    this.seconds += seconds;
    this.share = this._judge(moment, seconds);
    if (this.share >= 1) this._finishMove();
    else if (move.isSpoilt?.(moment) === true) this._startOver();
  }

  /** The fight itself is won, which is all that a checkride asks. */
  win(): void {
    if (this.goal) this._finishGoal(this.goal);
  }

  protected _begin({ judge }: Move, moment: Moment): Judge {
    if (typeof judge === "function") return judge(moment);

    const course = new GateCourse(judge, moment, this._groundHeight);

    this.course = course;

    return (now) => course.advance(now);
  }

  /** Back to the first move of the goal, while its clock runs on. */
  protected _startOver(): void {
    this._judge = null;
    this.share = 0;
    this._move = 0;
  }

  protected _finishMove(): void {
    const { goal } = this;

    this._judge = null;
    this.course = null;
    this.share = 0;
    this._move += 1;
    if (!goal) return;
    if (this._move < goal.moves.length) this._listener.onMove?.();
    else this._finishGoal(goal);
  }

  protected _finishGoal({ title, parSeconds }: Goal): void {
    const grade = gradeOf(this.seconds, parSeconds);

    this.streak = grade === "PERFECT" ? this.streak + 1 : 0;

    const mark = {
      title,
      grade,
      points: pointsOf(this.seconds, parSeconds, this.streak),
      seconds: this.seconds,
    };

    this.points += mark.points;
    this.praise = { ...mark, times: timesOf(this.streak) };
    this.praiseSeconds = PRAISE_SECONDS;
    this._move = 0;
    this._judge = null;
    this.course = null;
    this.seconds = 0;
    this.share = 0;
    this.marks.push(mark);
    this._listener.onGoal?.(mark);
    if (this.isPassed) this._listener.onPass?.();
  }
}
