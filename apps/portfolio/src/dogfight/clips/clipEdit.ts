import type { Who } from "../combat/seats";
import type { OrbitPose } from "../replay/Orbit";
import {
  mergeSlow,
  paceAmong,
  SLOW_PACE,
  type Span,
} from "../replay/slowMotion";
import type { Shot } from "../replay/useFlightReplay";

/** The angles that a clip can have. A hand that turns one has it in orbit. */
export const CLIP_SHOTS = [
  "auto",
  "chase",
  "cinematic",
  "orbit",
  "tail",
  "nose",
  "flyby",
  "above",
] as const satisfies readonly Shot[];

export type ClipShot = (typeof CLIP_SHOTS)[number];

/** From where a part of a clip is seen. */
export type ClipView = {
  shot: ClipShot;
  jet: Who;
  /** Followed in place of the jet, for as long as it is in the air */
  missile: number | null;
  /** Where a hand has put the camera, in orbit */
  pose: OrbitPose | null;
};

/** A view, and the second of the flight that it begins at. */
export type ClipCut = ClipView & { seconds: number };

/** What a clip is made of, in seconds from the flight's start. */
export type ClipEdit = {
  fromSeconds: number;
  untilSeconds: number;
  /** In their order. The first is on from the flight's start */
  cuts: readonly ClipCut[];
  /** The losses that it tells of, and is slow round */
  kills: readonly number[];
  title: string;
};

/** What is slow in it. */
export const MOTIONS = ["none", "kills", "all"] as const;

export type Motion = (typeof MOTIONS)[number];

export const LENGTHS = [5, 10, 15, 30] as const;

export const SHORTEST_SECONDS = 1;
/** A longer one takes a phone's memory, and nobody's patience. */
export const LONGEST_CLIP_SECONDS = 60;
const HALF_PACE = 0.5;
/** Of what is shown, how much is before the kill. */
const BEFORE_SHARE = 0.6;
/** A view is on for at least so long. */
const APART_SECONDS = 0.3;
const HALVINGS = 30;

const clamp = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), most);

/** How much of the flight a clip can have. */
export const mostSecondsOf = (motion: Motion): number =>
  motion === "all" ? LONGEST_CLIP_SECONDS * HALF_PACE : LONGEST_CLIP_SECONDS;

/**
 * How fast the flight goes by at a moment of the clip.
 * @hot
 */
export const paceAt = (
  seconds: number,
  kills: readonly number[],
  motion: Motion,
): number => {
  if (motion === "all") return HALF_PACE;

  return motion === "kills" ? paceAmong(seconds, kills) : 1;
};

const overlapOf = (one: Span, other: Span): number =>
  Math.max(
    Math.min(one.until, other.until) - Math.max(one.from, other.from),
    0,
  );

/** How long the clip is by a moment of the flight, as it is watched. */
export const elapsedAt = (
  { fromSeconds, kills }: Pick<ClipEdit, "fromSeconds" | "kills">,
  motion: Motion,
  seconds: number,
): number => {
  const shown = Math.max(seconds - fromSeconds, 0);

  if (motion === "none") return shown;
  if (motion === "all") return shown / HALF_PACE;

  let slow = 0;

  for (const span of mergeSlow(kills)) {
    slow += overlapOf(span, { from: fromSeconds, until: seconds });
  }

  return shown + slow * (1 / SLOW_PACE - 1);
};

export const lengthOf = (edit: ClipEdit, motion: Motion): number =>
  elapsedAt(edit, motion, edit.untilSeconds);

/** The kill that a clip is about, if one is in it. */
const killIn = ({
  fromSeconds,
  untilSeconds,
  kills,
}: ClipEdit): number | null =>
  kills.findLast((kill) => kill >= fromSeconds && kill <= untilSeconds) ?? null;

/**
 * Makes it as long as is wished for, round its kill or else its middle.
 * @param lastSeconds Until when there is something to see
 */
export const withLength = (
  edit: ClipEdit,
  motion: Motion,
  wantedSeconds: number,
  lastSeconds: number,
): ClipEdit => {
  const kill = killIn(edit);
  const middle = (edit.fromSeconds + edit.untilSeconds) / 2;
  const beforeShare = kill === null ? 1 / 2 : BEFORE_SHARE;
  const spread = (seconds: number): ClipEdit => {
    const start = (kill ?? middle) - seconds * beforeShare;
    const fromSeconds = clamp(start, 0, Math.max(lastSeconds - seconds, 0));

    return {
      ...edit,
      fromSeconds,
      untilSeconds: Math.min(fromSeconds + seconds, lastSeconds),
    };
  };
  let least = 0;
  let most = Math.min(lastSeconds, wantedSeconds);

  for (let i = 0; i < HALVINGS; i += 1) {
    const half = (least + most) / 2;

    if (lengthOf(spread(half), motion) < wantedSeconds) least = half;
    else most = half;
  }

  return spread(most);
};

/** Moves one end of it, and never past the other or too far from it. */
export const trimmed = (
  edit: ClipEdit,
  end: "fromSeconds" | "untilSeconds",
  seconds: number,
  { lastSeconds, motion }: { lastSeconds: number; motion: Motion },
): ClipEdit => {
  const { fromSeconds, untilSeconds } = edit;
  const most = mostSecondsOf(motion);

  return end === "fromSeconds"
    ? {
        ...edit,
        fromSeconds: clamp(
          seconds,
          Math.max(untilSeconds - most, 0),
          Math.max(untilSeconds - SHORTEST_SECONDS, 0),
        ),
      }
    : {
        ...edit,
        untilSeconds: clamp(
          seconds,
          Math.min(fromSeconds + SHORTEST_SECONDS, lastSeconds),
          Math.min(fromSeconds + most, lastSeconds),
        ),
      };
};

/**
 * The place of the view that is on at a moment.
 * @hot
 */
export const placeAt = (cuts: readonly ClipCut[], seconds: number): number => {
  let place = 0;

  while (place < cuts.length - 1 && cuts[place + 1]!.seconds <= seconds) {
    place += 1;
  }

  return place;
};

/** The views that are seen of it, each with its own span. */
export const partsOf = ({
  fromSeconds,
  untilSeconds,
  cuts,
}: ClipEdit): readonly (Span & { cut: ClipCut })[] =>
  cuts
    .map((cut, place) => ({
      cut,
      from: Math.max(cut.seconds, fromSeconds),
      until: Math.min(cuts[place + 1]?.seconds ?? Infinity, untilSeconds),
    }))
    .filter(({ from, until }) => until > from);

/** Has the view that is on at a moment be another one. */
export const withView = (
  edit: ClipEdit,
  seconds: number,
  view: Partial<ClipView>,
): ClipEdit => {
  const place = placeAt(edit.cuts, seconds);

  return {
    ...edit,
    cuts: edit.cuts.map((cut, i) => (i === place ? { ...cut, ...view } : cut)),
  };
};

/** Whether there is room for another view to begin at a moment. */
export const canSplit = (edit: ClipEdit, seconds: number): boolean =>
  partsOf(edit).some(
    ({ from, until }) =>
      seconds - from >= APART_SECONDS && until - seconds >= APART_SECONDS,
  );

/** Has another view begin at a moment, which is at first the same. */
export const split = (edit: ClipEdit, seconds: number): ClipEdit => {
  if (!canSplit(edit, seconds)) return edit;

  const cut = { ...edit.cuts[placeAt(edit.cuts, seconds)]!, seconds };

  return {
    ...edit,
    cuts: [...edit.cuts, cut].toSorted(
      (one, other) => one.seconds - other.seconds,
    ),
  };
};

/** Has the view that is on go on over the one before it, or else after it. */
export const join = (edit: ClipEdit, seconds: number): ClipEdit => {
  const { cuts, fromSeconds } = edit;
  const place = placeAt(cuts, seconds);
  const isFirst = cuts[place]!.seconds <= fromSeconds;
  const gone = isFirst ? place + 1 : place - 1;

  if (!cuts[gone]) return edit;

  const kept = isFirst
    ? cuts[place]!
    : { ...cuts[place]!, seconds: cuts[gone].seconds };

  return {
    ...edit,
    cuts: cuts.flatMap((cut, i) => {
      if (i === gone) return [];

      return [i === place ? kept : cut];
    }),
  };
};
