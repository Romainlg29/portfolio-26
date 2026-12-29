import { Vector3 } from "three";
import type { Gate, GateCourse } from "../school/GateCourse";
import {
  LANDING_SECONDS,
  type LessonRun,
  type Praise,
  PRAISE_SECONDS,
} from "../school/LessonRun";
import type { Moment } from "../school/Moment";
import type { Gap, Rival } from "../school/ghosts/Ghost";
import type { School } from "../school/School";
import { nameControls, readDevice } from "../school/controlNames";
import { formatSeconds } from "../school/formatSeconds";
import { MOST_STARS } from "@/deck/lessons";
import { tapeY } from "./layout";
import type { Ink, Scope, Segment, Spot } from "./Scope";

const UP = new Vector3(0, 1, 0);
const CORNERS = 28;
/** As many rings as are shown at once, the one to fly through first. */
const SHOWN_GATES = 3;
const NAUTICAL_MILES = 1 / 1852;
/** Round the middle, in shares of the shorter side, where the arrow points. */
const ARROW = 0.2;
/** Letters of the instructions, of the picture's width. */
const WORDS_SHARE = 0.9;
const LETTER_WIDTH = 0.62;
const HOW_SIZE = 12;
/** How long praise takes to come in. */
const ARRIVES_SECONDS = 0.18;

/** So near, the ghost is all round the pilot, or as good as beside them. */
const NAMED_FROM_METERS = 60;
const RIVALS: Readonly<Record<Rival, string>> = {
  best: "YOUR BEST",
  instructor: "THE INSTRUCTOR",
};

/** What the display reads of the school. */
export type Taught = Pick<School, "run" | "moment" | "ghost" | "instructor">;

const right = new Vector3();
const over = new Vector3();
const corner = new Vector3();
const toGate = new Vector3();
const toGhost = new Vector3();
const spot: Spot = { x: 0, y: 0, isAhead: false };

/** A ring round its place, square to the way through it. */
const ringOf = (
  scope: Scope,
  { place, way }: Gate,
  radiusMeters: number,
  { position }: Moment,
): readonly Segment[] => {
  const segments: Segment[] = [];
  let before: { x: number; y: number } | null = null;

  right.crossVectors(way, UP).normalize();
  over.crossVectors(right, way);
  for (let i = 0; i <= CORNERS; i += 1) {
    const angle = (i / CORNERS) * Math.PI * 2;

    corner
      .subVectors(place, position)
      .addScaledVector(right, Math.cos(angle) * radiusMeters)
      .addScaledVector(over, Math.sin(angle) * radiusMeters);
    scope.spotOf(corner, spot);

    const now = spot.isAhead ? { x: spot.x, y: spot.y } : null;

    if (before && now) segments.push([before.x, before.y, now.x, now.y]);
    before = now;
  }

  return segments;
};

/** Points the way to a ring that is out of the picture, clear of the words above. */
const paintArrow = (scope: Scope, wordsEnd: number): void => {
  const { middleX, middleY, scale } = scope;
  const angle = Math.atan2(spot.y - middleY, spot.x - middleX);
  const far = Math.min(scope.width, scope.height) * ARROW;
  const [across, down] = [Math.cos(angle), Math.sin(angle)];
  const centre = Math.max(middleY + down * far, wordsEnd + 22 * scale);
  const at = (reach: number, side: number): [number, number] => [
    middleX + across * (far + reach * scale) - down * side * scale,
    centre + (down * reach + across * side) * scale,
  ];

  scope.shape([at(0, -11), at(18, 0), at(0, 11), at(5, 0)], "bright", {
    fill: 1,
  });
};

type ShownCourse = {
  course: GateCourse;
  moment: Moment;
  /** Where the words over it end, in pixels from the top */
  wordsEnd: number;
  /** Whether the next one has its number and its distance beside it */
  isNamed: boolean;
};

const paintGates = (
  scope: Scope,
  { course, moment, wordsEnd, isNamed }: ShownCourse,
): void => {
  const { gates, passed, radiusMeters } = course;
  const shown = gates.slice(passed, passed + SHOWN_GATES);

  for (const [index, gate] of shown.entries()) {
    const ink: Ink = index === 0 ? "bright" : "dim";

    scope.strokes(
      ringOf(scope, gate, radiusMeters, moment),
      ink,
      index === 0 ? 3.2 : 1.6,
    );
  }

  const { next } = course;

  if (!next) return;

  toGate.subVectors(next.place, moment.position);
  scope.spotOf(toGate, spot);
  if (!scope.isOnPicture(spot, 24)) {
    paintArrow(scope, wordsEnd);

    return;
  }
  if (!isNamed) return;

  scope.text(
    `${passed + 1}/${gates.length}  ${(toGate.length() * NAUTICAL_MILES).toFixed(1)}`,
    {
      x: spot.x,
      y:
        spot.y +
        scope.pixelsOff(Math.atan(radiusMeters / toGate.length())) +
        16 * scope.scale,
    },
    { size: 12, ink: "bright", align: "center" },
  );
};

/** Breaks a sentence into lines that a phone has room for. */
const breakWords = (words: string, letters: number): readonly string[] => {
  const lines: string[] = [];

  for (const word of words.split(" ")) {
    const line = lines.at(-1);

    if (line === undefined || line.length + word.length + 1 > letters) {
      lines.push(word);
    } else lines[lines.length - 1] = `${line} ${word}`;
  }

  return lines;
};

/** While somebody else has the stick. */
const SHOWS = "The instructor flies. To take over: {pull}.";

const BAR = { width: 190, height: 5 } as const;

/** How much of the move is done, and one mark for each goal over it. */
const paintProgress = (scope: Scope, run: LessonRun, y: number): void => {
  const { middleX, scale } = scope;
  const width = BAR.width * scale;
  const left = middleX - width / 2;

  scope.strokes([[left, y, left + width, y]], "dim", 1);
  if (run.share > 0) {
    scope.strokes([[left, y, left + width * run.share, y]], "bright", 4);
  }
};

/**
 * What to do now, and how.
 * @returns Where the words end, in pixels from the top
 */
const paintMove = (
  scope: Scope,
  run: LessonRun,
  { moment, instructor }: Taught,
): number => {
  const { goal, move, goals, marks, points, streak, lesson } = run;
  const { middleX, scale } = scope;
  const top = tapeY(scope) + 44 * scale;

  if (!goal || !move) return top;

  const score =
    points > 0
      ? `   ${points.toLocaleString("en")}${streak > 1 ? `  STREAK ${streak}` : ""}`
      : "";

  scope.text(
    `${marks.length + 1}/${goals.length} ${goal.title.toUpperCase()}${score}`,
    { x: middleX, y: top },
    { size: 11, ink: "dim", align: "center" },
  );
  scope.text(
    move.cue,
    { x: middleX, y: top + 22 * scale },
    { size: 20, ink: "bright", align: "center" },
  );

  const letters = Math.floor(
    (scope.width * WORDS_SHARE) / (HOW_SIZE * scale * LETTER_WIDTH),
  );
  const lines = [
    ...breakWords(nameControls(move.how, readDevice()), Math.min(letters, 64)),
    ...(lesson.reading ? [lesson.reading(moment, run.allSeconds)] : []),
    ...(instructor.isFlying
      ? breakWords(nameControls(SHOWS, readDevice()), letters)
      : []),
  ];

  for (const [index, line] of lines.entries()) {
    scope.text(
      line,
      { x: middleX, y: top + (43 + index * 16) * scale },
      { size: HOW_SIZE, align: "center" },
    );
  }

  const end = top + (45 + lines.length * 16) * scale;

  paintProgress(scope, run, end);

  return end;
};

const describeGap = ({ rival, seconds }: Gap): string => {
  const far = `${Math.abs(seconds).toFixed(1)} S`;

  return `${far} ${seconds < 0 ? "FASTER" : "SLOWER"} THAN ${RIVALS[rival]}`;
};

/** Where the ghost goes next: the shape of the figure, ahead of the pilot. */
const paintGhostWay = (scope: Scope, { ghost, moment }: Taught): void => {
  const segments: Segment[] = [];

  // A piece, and then none: it is no ring to fly through
  for (let i = 0; i + 1 < ghost.way.length; i += 2) {
    // Right beside the pilot it would lie across the cockpit
    if (ghost.way[i]!.distanceTo(moment.position) < NAMED_FROM_METERS) continue;

    const from = scope.spotOf(
      toGhost.subVectors(ghost.way[i]!, moment.position),
      spot,
    );
    const { x, y, isAhead } = from;

    scope.spotOf(toGhost.subVectors(ghost.way[i + 1]!, moment.position), spot);
    if (isAhead && spot.isAhead) segments.push([x, y, spot.x, spot.y]);
  }

  scope.strokes(segments, "dim", 1.6);
};

/** Shows where the ghost goes, and says whose it is right under it. */
const paintGhost = (scope: Scope, taught: Taught): void => {
  const { ghost, moment } = taught;

  if (ghost.rival === null) return;

  paintGhostWay(scope, taught);
  if (ghost.meters < NAMED_FROM_METERS) return;

  scope.spotOf(toGhost.subVectors(ghost.position, moment.position), spot);
  if (!scope.isOnPicture(spot, 24)) return;

  scope.text(
    RIVALS[ghost.rival],
    { x: spot.x, y: spot.y + 22 * scope.scale },
    { size: 11, align: "center" },
  );
};

const describeTimes = (times: number): string =>
  times > 1 ? `  x${times}` : "";

type ShownPraise = Praise & {
  secondsLeft: number;
  gap: Gap | null;
  isCalm: boolean;
};

/** A goal is flown: how well, and what for. */
const paintPraise = (
  scope: Scope,
  { grade, points, times, secondsLeft, gap, isCalm }: ShownPraise,
): void => {
  const { middleX, middleY, scale } = scope;
  const passed = PRAISE_SECONDS - secondsLeft;
  const arrived = isCalm ? 1 : Math.min(passed / ARRIVES_SECONDS, 1);
  const y = middleY - 96 * scale;

  scope.faded(Math.min(secondsLeft / 0.4, arrived), () => {
    scope.text(
      grade,
      { x: middleX, y },
      {
        size: 30 + 22 * (1 - arrived),
        ink: grade === "PERFECT" ? "bright" : "green",
        align: "center",
      },
    );
    scope.text(
      `+${points}${describeTimes(times)}`,
      { x: middleX, y: y + 28 * scale },
      { size: 16, align: "center" },
    );
    if (gap) {
      scope.text(
        describeGap(gap),
        { x: middleX, y: y + 48 * scale },
        { size: 12, align: "center" },
      );
    }
  });
};

/** All of it is flown: the stars come in one after the other. */
const paintPassed = (scope: Scope, run: LessonRun, isCalm: boolean): void => {
  const { middleX, scale } = scope;
  const y = tapeY(scope) + 70 * scale;
  const { stars, points, passedSeconds } = run;

  scope.text(
    run.day === null ? "LESSON PASSED" : "CHALLENGE DONE",
    { x: middleX, y },
    { size: 24, ink: "bright", align: "center" },
  );
  if (run.day !== null) {
    scope.text(
      formatSeconds(run.allSeconds),
      { x: middleX, y: y + 38 * scale },
      { size: 32, ink: "bright", align: "center" },
    );

    return;
  }
  for (let i = 0; i < MOST_STARS; i += 1) {
    const isIn = isCalm || passedSeconds > (i + 1) * (LANDING_SECONDS / 8);
    const isWon = i < stars && isIn;

    paintStar(
      scope,
      { x: middleX + (i - 1) * 42 * scale, y: y + 38 * scale },
      isWon,
    );
  }
  scope.text(
    `${points.toLocaleString("en")} POINTS`,
    { x: middleX, y: y + 74 * scale },
    { size: 14, align: "center" },
  );
};

const paintStar = (
  scope: Scope,
  { x, y }: { x: number; y: number },
  isWon: boolean,
): void => {
  const corners = Array.from({ length: 10 }, (_corner, index) => {
    const angle = (index / 10) * Math.PI * 2 - Math.PI / 2;
    const reach = (index % 2 === 0 ? 15 : 6.5) * scope.scale;

    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach] as const;
  });

  scope.shape(corners, isWon ? "bright" : "dim", { fill: isWon ? 1 : 0 });
};

/** What a lesson adds to the display: rings, what to do, and how it goes. */
export const paintLesson = (
  scope: Scope,
  taught: Taught,
  isCalm: boolean,
): void => {
  const { run, moment, ghost } = taught;

  if (!run) return;

  const { course, praise, praiseSeconds: secondsLeft } = run;

  if (praise) {
    paintPraise(scope, { ...praise, secondsLeft, gap: ghost.gap, isCalm });
  }
  if (run.isPassed) {
    paintPassed(scope, run, isCalm);

    return;
  }

  const wordsEnd = paintMove(scope, run, taught);

  paintGhost(scope, taught);

  if (course) {
    paintGates(scope, { course, moment, wordsEnd, isNamed: !run.praise });
  }
};
