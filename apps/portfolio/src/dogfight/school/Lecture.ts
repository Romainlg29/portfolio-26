import { isLesson, LESSON_IDS, type LessonId } from "@/deck/lessons";
import type { RankId } from "@/deck/useRecords";
import type { Ended } from "../net/messages";
import { INSTRUCTOR, type InstructorLine } from "../voices/lines";
import { TIPS } from "./coach/tips";
import type { LessonRun, Mark } from "./LessonRun";

const GRADES: Readonly<Record<Mark["grade"], InstructorLine>> = {
  PERFECT: "F01",
  GOOD: "F02",
  DONE: "F03",
};

const PROMOTIONS: Readonly<Record<RankId, InstructorLine | null>> = {
  cadet: null,
  wingman: "F08",
  flightLead: "F09",
  ace: "F10",
  legend: "F11",
};

/** What a lesson is for. They are numbered as the lessons are taught. */
export const briefingOf = (id: LessonId): InstructorLine =>
  `B${String(LESSON_IDS.indexOf(id) + 1).padStart(2, "0")}` as InstructorLine;

const linesOf = ({ id, goals }: LessonRun): readonly InstructorLine[] => [
  ...(isLesson(id) ? [briefingOf(id)] : []),
  ...goals.flatMap(({ moves }) => moves.map(({ line }) => line)),
  ...Object.values(GRADES),
  ...Object.values(INSTRUCTOR),
];

/** All that a coach may say in a fight. */
export const COACH_LINES: readonly InstructorLine[] = TIPS.map(
  ({ line }) => line,
);

/** How a flight went, as far as there is a word for it. */
export type Outcome = {
  isPassed: boolean;
  isBest: boolean;
  /** By what end. Unknown to one who only looks at the lesson */
  ending: Ended["ending"] | undefined;
  /** Whether the next chapter was shut before */
  opensChapter?: boolean;
  promotion?: RankId | null;
};

/** Finds the words for how a lesson goes. Who says them, and if at all, is not its part. */
export class Lecture {
  /** What there may be to say in the flight that is on */
  lines: readonly InstructorLine[] = [];
  protected readonly _listeners = new Set<
    (lines: readonly InstructorLine[]) => void
  >();
  /** Nobody is told twice in a visit what a lesson is for */
  protected readonly _briefed = new Set<LessonId>();
  protected _run: LessonRun | null = null;
  protected _hasBegun = false;
  protected _wasShown = false;
  /** The last move that was called out */
  protected _called: InstructorLine | null = null;

  /** Calls back with what is to be said now, in place of all before it. */
  onSay(listener: (lines: readonly InstructorLine[]) => void): () => void {
    this._listeners.add(listener);

    return () => void this._listeners.delete(listener);
  }

  begin(run: LessonRun | null): void {
    this._run = run;
    this._hasBegun = false;
    this._wasShown = false;
    this._called = null;
    this.lines = run ? linesOf(run) : COACH_LINES;
  }

  /**
   * Goes on by a frame of a lesson that is flown.
   * @param isShown Whether the instructor flies
   * @hot
   */
  advance(isShown: boolean): void {
    if (!this._hasBegun) this._open(isShown);
    else if (isShown !== this._wasShown) this._changeHands(isShown);
    this._wasShown = isShown;
  }

  move(): void {
    this._say(this._nextMove());
  }

  spoil(): void {
    this._called = null;
    this._say([INSTRUCTOR.again, ...this._nextMove()]);
  }

  grade(grade: Mark["grade"]): void {
    const { _run: run } = this;
    const passed = run?.day === null ? INSTRUCTOR.passed : INSTRUCTOR.dayDone;

    this._say([
      GRADES[grade],
      ...(run?.isPassed === true ? [passed] : this._nextMove()),
    ]);
  }

  tip(line: InstructorLine): void {
    this._say([line]);
  }

  end({
    isPassed,
    isBest,
    ending,
    opensChapter = false,
    promotion = null,
  }: Outcome): void {
    const { _run: run } = this;

    this._run = null;
    if (!isPassed) {
      // Whoever stops by themselves knows it
      this._say(ending === "forfeited" ? [] : [INSTRUCTOR.failed]);

      return;
    }

    const rank = promotion === null ? null : PROMOTIONS[promotion];

    this._say([
      ...(run?.day !== null && isBest ? [INSTRUCTOR.dayBest] : []),
      ...(opensChapter ? [INSTRUCTOR.nextChapter] : []),
      ...(rank === null ? [] : [rank]),
    ]);
  }

  dispose(): void {
    this._listeners.clear();
  }

  protected _changeHands(isShown: boolean): void {
    this._called = null;
    this._say([
      isShown ? INSTRUCTOR.flies : INSTRUCTOR.handsOver,
      ...this._nextMove(),
    ]);
  }

  protected _open(isShown: boolean): void {
    const id = this._run?.id;
    const isNew = id !== undefined && isLesson(id) && !this._briefed.has(id);

    this._hasBegun = true;
    if (isNew) this._briefed.add(id);
    this._say([
      ...(isShown ? [INSTRUCTOR.flies] : []),
      ...(isNew ? [briefingOf(id)] : []),
      ...this._nextMove(),
    ]);
  }

  /** The move that is on, but not twice in a row: a drone after a drone is the same. */
  protected _nextMove(): readonly InstructorLine[] {
    const line = this._run?.move?.line;

    if (line === undefined || line === this._called) return [];

    this._called = line;

    return [line];
  }

  protected _say(lines: readonly InstructorLine[]): void {
    if (lines.length === 0) return;

    for (const listener of this._listeners) listener(lines);
  }
}
