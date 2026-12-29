import { Quaternion, Vector3 } from "three";
import type { LessonRun } from "../LessonRun";
import type { FlownLesson, Goal } from "../flownLesson";
import type { Moment } from "../Moment";
import { type GhostChoice, useAids } from "../useAids";
import { placeOnTrack, Start, type Track, TrackRecorder } from "./Track";
import {
  keepBest,
  loadInstructorTracks,
  readBest,
  type Tracks,
} from "./tracks";

/** It never flies into a hill that was not there before. */
const LOWEST_METERS = 30;

/** What takes less is a press of a key, or a push of the lever. */
const SHORTEST_SECONDS = 9;

export type Rival = Exclude<GhostChoice, "off">;

/** How a goal went against the ghost: less than nothing is ahead of it. */
export type Gap = { rival: Rival; seconds: number };

/**
 * Whether a goal is the same race each time. With another jet about, only the first
 * begins alike: later on that one is somewhere else.
 */
export const isRace = (
  { setting, goals }: FlownLesson,
  goal: number,
): boolean => {
  const isShort = (goals[goal]?.parSeconds ?? 0) < SHORTEST_SECONDS;

  if (setting.type === "train" || isShort) return false;

  return goal === 0 || setting.drill === "free";
};

/** Its way is shown for so long ahead of it, in as many pieces. */
const WAY_SECONDS = 4;
const WAY_PIECES = 16;

const NORTH = new Vector3(0, 0, -1);

/** Of rings that stay where they are: the ghost has to go through the same ones. */
const firstPlaceOf = ({ moves }: Goal): Vector3 | null => {
  const judge = moves[0]?.judge;

  return typeof judge === "object" && "places" in judge
    ? (judge.places[0] ?? null)
    : null;
};

const NONE: Tracks = new Map();

/**
 * Flies along in a lesson as somebody has flown it before: the pilot at their best, or the
 * instructor. Each goal is a race of its own, from where the pilot begins it.
 */
export class Ghost {
  readonly position = new Vector3();
  readonly attitude = new Quaternion();
  /** Whose flight it is, or null while there is none to be seen */
  rival: Rival | null = null;
  /** Where it goes next, from where it is */
  readonly way = Array.from({ length: WAY_PIECES + 1 }, () => new Vector3());
  /** How far off the pilot it flies */
  meters = 0;
  /** How the last goal went against it */
  gap: Gap | null = null;

  protected readonly _groundHeight: (x: number, z: number) => number;
  protected readonly _recorder = new TrackRecorder();
  protected readonly _start = new Start();
  protected readonly _next = {
    position: new Vector3(),
    attitude: new Quaternion(),
  };
  protected _best: Tracks = NONE;
  protected _instructor: Tracks = NONE;
  protected _run: LessonRun | null = null;
  /** The number of the goal that is raced, or null before the first */
  protected _goal: number | null = null;

  constructor(groundHeight: (x: number, z: number) => number) {
    this._groundHeight = groundHeight;
  }

  /** @param run None for a flight that is no lesson */
  begin(run: LessonRun | null): void {
    this._run = run;
    this._goal = null;
    this._best = run ? readBest(run.id) : NONE;
    this._instructor = NONE;
    this.rival = null;
    this.gap = null;
    if (run) void this._meetInstructor(run);
  }

  /**
   * Goes on by a frame, before the lesson does.
   * @hot
   */
  advance(moment: Moment, attitude: Quaternion): void {
    const { _run: run } = this;

    this.rival = null;
    if (!run?.goal) return;

    const goal = run.marks.length;

    if (!isRace(run.lesson, goal)) return;
    if (goal !== this._goal) {
      this._goal = goal;
      this._beginGoal(run.goal, moment);
    }
    this._recorder.add(run.seconds, moment.position, attitude);

    const rival = this._rivalOf(goal);

    if (rival) this._fly(rival, goal, run.seconds, moment);
  }

  /** A goal is flown: it is the one to beat from now on, if none was faster. */
  finish(goal: number, seconds: number): void {
    const { _run: run } = this;

    this.gap = null;
    if (!run || goal !== this._goal) return;

    const rival = this._rivalOf(goal);
    const against = rival && this._tracksOf(rival).get(goal);

    if (run.isAssisted) return;
    if (rival && against) {
      this.gap = { rival, seconds: seconds - against.seconds };
    }

    const before = this._best.get(goal);

    if (before && before.seconds <= seconds) return;

    const track = this._recorder.end(seconds);

    if (!track) return;

    this._best = new Map(this._best).set(goal, track);
    keepBest(run.id, this._best);
  }

  /** Lets a goal begin where the pilot is, or where its rings are. */
  protected _beginGoal(goal: Goal, { position, heading }: Moment): void {
    const place = firstPlaceOf(goal);
    const from = place ?? position;
    const way = place ? NORTH : heading;

    this._start.set(from, way);
    this._recorder.begin(from, way);
  }

  protected async _meetInstructor(run: LessonRun): Promise<void> {
    try {
      const lessons = await loadInstructorTracks();

      if (this._run === run) this._instructor = lessons[run.id] ?? NONE;
    } catch {
      // Off the net there is only the pilot's own
    }
  }

  protected _tracksOf(rival: Rival): Tracks {
    return rival === "best" ? this._best : this._instructor;
  }

  /** Whoever has flown nothing yet has the instructor to follow. */
  protected _rivalOf(goal: number): Rival | null {
    const { ghost } = useAids.getState();

    if (ghost === "off" || this._run?.isAssisted === true) return null;
    if (ghost === "best" && this._best.has(goal)) return "best";

    return this._instructor.has(goal) ? "instructor" : null;
  }

  /** @hot */
  protected _clearGround(spot: Vector3): void {
    spot.y = Math.max(
      spot.y,
      this._groundHeight(spot.x, spot.z) + LOWEST_METERS,
    );
  }

  /** @hot */
  protected _fly(
    rival: Rival,
    goal: number,
    seconds: number,
    { position }: Moment,
  ): void {
    const track: Track = this._tracksOf(rival).get(goal)!;

    // Once it is there, it has nothing more to show
    if (!placeOnTrack(track, this._start, seconds, this)) return;

    this._clearGround(this.position);
    for (let index = 0; index < this.way.length; index += 1) {
      const later = seconds + (index / WAY_PIECES) * WAY_SECONDS;

      placeOnTrack(track, this._start, later, this._next);
      this._clearGround(this.way[index]!.copy(this._next.position));
    }
    this.meters = this.position.distanceTo(position);
    this.rival = rival;
  }
}
