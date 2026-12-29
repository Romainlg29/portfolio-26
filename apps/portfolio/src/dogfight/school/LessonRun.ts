import type { LessonId } from "@/deck/lessons";
import type { LessonProgress } from "../net/messages";
import { GateCourse } from "./GateCourse";
import {
  type DayId,
  dayIdOf,
  type FlownLesson,
  type Goal,
  type Move,
} from "./flownLesson";

/** How long the praise for a goal stays before the eyes. */
export const PRAISE_SECONDS = 2.2;
/** And all of the lesson, before it ends. */
export const LANDING_SECONDS = 3.4;
/** Farther off than this, the clock goes by the one of the rules again. */
const CLOCK_SLACK_SECONDS = 0.25;

/** How a goal went. */
export type Mark = LessonProgress["marks"][number] & { title: string };

export type RunListener = {
  /** A move is done, and another one follows */
  onMove?: () => void;
  /** A figure went wrong, and begins again */
  onSpoilt?: () => void;
  onGoal?: (mark: Mark) => void;
  /** All goals are flown */
  onPass?: () => void;
};

/** What is flown: a lesson of the school, or the challenge of a day by its number. */
export type Flown = { id: LessonId | number; lesson: FlownLesson };

/**
 * One lesson as it is flown: what is to be done now, and what it has brought. The rules
 * say so, a few times a second. This only goes on with the clock in between.
 */
export class LessonRun {
  readonly id: LessonId | DayId;
  /** The day whose challenge it is, or null for a lesson of the school */
  readonly day: number | null;
  readonly lesson: FlownLesson;
  readonly marks: Mark[] = [];
  /** None until it is passed */
  stars = 0;
  /** Whether the instructor has flown some of it, which then counts for nothing */
  isAssisted = false;
  /** Into the goal that is on */
  seconds = 0;
  /** How much of the move is done, from 0 to 1 */
  share = 0;
  /** The rings that are flown through now, if there are any */
  course: GateCourse | null = null;
  /** What was done just now, for as long as it is praised */
  praise: Mark | null = null;
  praiseSeconds = 0;
  /** Since the last goal was flown */
  passedSeconds = 0;

  protected readonly _listener: RunListener;
  protected _move = 0;

  constructor({ id, lesson }: Flown, listener: RunListener = {}) {
    const isDay = typeof id === "number";

    this.id = isDay ? dayIdOf(id) : id;
    this.day = isDay ? id : null;
    this.lesson = lesson;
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

  get points(): number {
    return this.marks.reduce((sum, { points }) => sum + points, 0);
  }

  /** How many goals in a row were perfect, up to now. */
  get streak(): number {
    const isPerfect = this.marks.map(({ grade }) => grade === "PERFECT");

    return isPerfect.length - 1 - isPerfect.lastIndexOf(false);
  }

  /** Since the first goal began, up to the last one that was flown or is on. */
  get allSeconds(): number {
    return this.marks.reduce((sum, mark) => sum + mark.seconds, this.seconds);
  }

  /** Takes in what the rules say of it. */
  follow(told: LessonProgress): void {
    this._followCourse(told);
    this.share = told.share;
    this.stars = told.stars ?? 0;

    const before = this._move;

    this._move = told.move;
    if (told.marks.length > this.marks.length) {
      for (const mark of told.marks.slice(this.marks.length)) {
        this._finishGoal(mark);
      }
      this.seconds = told.seconds;
    } else if (told.move > before) this._listener.onMove?.();
    else if (told.move < before) this._listener.onSpoilt?.();

    if (Math.abs(told.seconds - this.seconds) > CLOCK_SLACK_SECONDS) {
      this.seconds = told.seconds;
    }
  }

  /** Goes on by a frame of the flight. */
  advance(seconds: number): void {
    this.praiseSeconds = Math.max(this.praiseSeconds - seconds, 0);
    if (this.praiseSeconds === 0) this.praise = null;

    if (this.isPassed) this.passedSeconds += seconds;
    else this.seconds += seconds;
  }

  protected _followCourse({ course, marks, move }: LessonProgress): void {
    const isSame = marks.length === this.marks.length && move === this._move;

    if (!course) this.course = null;
    else if (this.course && isSame) this.course.follow(course);
    else this.course = new GateCourse(course);
  }

  protected _finishGoal(told: LessonProgress["marks"][number]): void {
    const mark = { ...told, title: this.goal?.title ?? "" };

    this.praise = mark;
    this.praiseSeconds = PRAISE_SECONDS;
    this.marks.push(mark);
    this._listener.onGoal?.(mark);
    if (this.isPassed) this._listener.onPass?.();
  }
}
