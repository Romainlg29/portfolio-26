import type { Who } from "../combat/seats";
import type { OrbitPose } from "../replay/Orbit";
import {
  mergeSlow,
  paceAmong,
  SLOW_PACE,
  type Span,
} from "../replay/slowMotion";
import type { Shot } from "../replay/useFlightReplay";
import type { ClipShape } from "./clipPicture";
import type { ClipText } from "./clipTexts";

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

/** How fast a part is: slow only round its kills, or all of it alike, as times real time. */
export type ClipSpeed = "kills" | number;

export const tellSpeed = (speed: number): string =>
  `${Number(speed.toFixed(2))}×`;

/** A piece of the flight, in seconds from its start, which is shown in one go. */
export type ClipPart = ClipView & {
  id: number;
  fromSeconds: number;
  untilSeconds: number;
  speed: ClipSpeed;
};

export type PartEnd = "fromSeconds" | "untilSeconds";

/** What kind of a video it is. */
export type ClipFormat = {
  shape: ClipShape;
  isFine: boolean;
  hasSound: boolean;
  /** Says where the game is */
  hasAddress: boolean;
};

/** What a clip is made of. */
export type ClipEdit = {
  /** One after the other as they are watched, from wherever in the flight */
  parts: readonly ClipPart[];
  texts: readonly ClipText[];
  format: ClipFormat;
  /** The losses that it tells of, and is slow round */
  kills: readonly number[];
};

/** Where in a clip something is: in which part, and at which second of the flight. */
export type ClipPlace = { place: number; seconds: number };

export const LENGTHS = [5, 10, 15, 30] as const;

export const SHORTEST_SECONDS = 0.5;
/** A longer one takes a phone's memory, and nobody's patience. */
export const LONGEST_CLIP_SECONDS = 60;
/** Of what is shown, how much is before the kill. */
const BEFORE_SHARE = 0.6;
const HALVINGS = 30;

const clamp = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), most);

/** One more than any that there is. */
export const nextId = (ones: readonly { id: number }[]): number =>
  Math.max(0, ...ones.map(({ id }) => id)) + 1;

/**
 * How fast the flight goes by at a moment of a part.
 * @hot
 */
export const paceAt = (
  { speed }: Pick<ClipPart, "speed">,
  seconds: number,
  kills: readonly number[],
): number => (speed === "kills" ? paceAmong(seconds, kills) : speed);

const overlapOf = (one: Span, other: Span): number =>
  Math.max(
    Math.min(one.until, other.until) - Math.max(one.from, other.from),
    0,
  );

/** How long a part is watched until a second of the flight. */
export const elapsedIn = (
  {
    fromSeconds,
    untilSeconds,
    speed,
  }: Pick<ClipPart, "fromSeconds" | "untilSeconds" | "speed">,
  seconds: number,
  kills: readonly number[],
): number => {
  const until = clamp(seconds, fromSeconds, untilSeconds);
  const shown = until - fromSeconds;

  if (speed !== "kills") return shown / speed;

  let slow = 0;

  for (const span of mergeSlow(kills)) {
    slow += overlapOf(span, { from: fromSeconds, until });
  }

  return shown + slow * (1 / SLOW_PACE - 1);
};

/** Finds where a value that only grows is as large as is wanted. */
const solve = (
  valueAt: (at: number) => number,
  wanted: number,
  from: number,
  until: number,
): number => {
  let least = from;
  let most = until;

  for (let i = 0; i < HALVINGS; i += 1) {
    const half = (least + most) / 2;

    if (valueAt(half) < wanted) least = half;
    else most = half;
  }

  return most;
};

/** Which second of the flight it is, once a part was watched for so long. */
export const secondsIn = (
  part: ClipPart,
  elapsed: number,
  kills: readonly number[],
): number => {
  const { fromSeconds, untilSeconds, speed } = part;

  if (speed !== "kills") {
    return clamp(fromSeconds + elapsed * speed, fromSeconds, untilSeconds);
  }

  return solve(
    (at) => elapsedIn(part, at, kills),
    elapsed,
    fromSeconds,
    untilSeconds,
  );
};

export const lengthOfPart = (part: ClipPart, kills: readonly number[]) =>
  elapsedIn(part, part.untilSeconds, kills);

/** When a part begins in the clip, or how long all is after the last. */
export const startOf = (
  { parts, kills }: Pick<ClipEdit, "parts" | "kills">,
  place: number,
): number => {
  let start = 0;

  for (let i = 0; i < place && i < parts.length; i += 1) {
    start += lengthOfPart(parts[i]!, kills);
  }

  return start;
};

export const lengthOf = (edit: Pick<ClipEdit, "parts" | "kills">): number =>
  startOf(edit, edit.parts.length);

/** When something is seen in the clip. */
export const elapsedAt = (
  edit: Pick<ClipEdit, "parts" | "kills">,
  { place, seconds }: ClipPlace,
): number =>
  startOf(edit, place) + elapsedIn(edit.parts[place]!, seconds, edit.kills);

/** What is seen at a moment of the clip. */
export const placeAt = (
  edit: Pick<ClipEdit, "parts" | "kills">,
  elapsed: number,
): ClipPlace => {
  const { parts, kills } = edit;
  let start = 0;
  let place = 0;

  while (place < parts.length - 1) {
    const length = lengthOfPart(parts[place]!, kills);

    if (start + length > elapsed) break;

    start += length;
    place += 1;
  }

  return { place, seconds: secondsIn(parts[place]!, elapsed - start, kills) };
};

const replacePart = (
  edit: ClipEdit,
  place: number,
  changes: Partial<ClipPart>,
): ClipEdit => ({
  ...edit,
  parts: edit.parts.map((part, i) =>
    i === place ? { ...part, ...changes } : part,
  ),
});

/** Which second of the flight an end is at, once it is pulled along the clip. */
export const pulledTo = (
  part: ClipPart,
  end: PartEnd,
  elapsed: number,
  { kills, lastSeconds }: Pick<ClipEdit, "kills"> & { lastSeconds: number },
): number => {
  // As if the part were all of the flight: it can be longer as well
  const all = { ...part, fromSeconds: 0, untilSeconds: lastSeconds };

  return secondsIn(all, elapsedIn(all, part[end], kills) + elapsed, kills);
};

/** What of the longest clip the other parts leave to one. */
const roomFor = (edit: ClipEdit, place: number): number =>
  LONGEST_CLIP_SECONDS -
  lengthOf(edit) +
  lengthOfPart(edit.parts[place]!, edit.kills);

/** What is written from the start of a part stays there, wherever that is. */
const withTextsFrom = (
  texts: readonly ClipText[],
  { id, fromSeconds: before }: ClipPart,
  fromSeconds: number,
): readonly ClipText[] =>
  texts.map((text) =>
    text.part === id && text.kill === null && text.seconds <= before
      ? { ...text, seconds: fromSeconds }
      : text,
  );

/** Moves one end of a part, and never past the other. */
export const trimmed = (
  edit: ClipEdit,
  place: number,
  { end, seconds }: { end: PartEnd; seconds: number },
  lastSeconds: number,
): ClipEdit => {
  const part = edit.parts[place]!;
  const { fromSeconds, untilSeconds } = part;
  const within = clamp(seconds, 0, lastSeconds);
  const isStart = end === "fromSeconds";
  const wanted = isStart
    ? Math.min(within, untilSeconds - SHORTEST_SECONDS)
    : Math.max(within, fromSeconds + SHORTEST_SECONDS);
  const pulled = { ...part, [end]: wanted };
  const room = roomFor(edit, place);

  // As far as the longest clip goes, and there it stays
  if (lengthOfPart(pulled, edit.kills) > room) return edit;

  const next = replacePart(edit, place, pulled);

  return isStart
    ? { ...next, texts: withTextsFrom(edit.texts, part, wanted) }
    : next;
};

/** Has the clip be as long as is wished for, by one of its parts. */
export const withLength = (
  edit: ClipEdit,
  place: number,
  wantedSeconds: number,
  lastSeconds: number,
): ClipEdit => {
  const { kills } = edit;
  const part = edit.parts[place]!;
  const { fromSeconds, untilSeconds } = part;
  const others = lengthOf(edit) - lengthOfPart(part, kills);
  const wanted = Math.max(wantedSeconds - others, SHORTEST_SECONDS);
  const kill =
    kills.findLast((one) => one >= fromSeconds && one <= untilSeconds) ?? null;
  const middle = kill ?? (fromSeconds + untilSeconds) / 2;
  const beforeShare = kill === null ? 1 / 2 : BEFORE_SHARE;
  const spread = (seconds: number): ClipPart => {
    const from = clamp(
      middle - seconds * beforeShare,
      0,
      Math.max(lastSeconds - seconds, 0),
    );

    return {
      ...part,
      fromSeconds: from,
      untilSeconds: Math.min(from + seconds, lastSeconds),
    };
  };
  const fastest = part.speed === "kills" ? 1 : part.speed;
  const seconds = solve(
    (at) => lengthOfPart(spread(at), kills),
    wanted,
    0,
    Math.min(lastSeconds, wanted * fastest),
  );
  const next = spread(seconds);

  return {
    ...replacePart(edit, place, next),
    texts: withTextsFrom(edit.texts, part, next.fromSeconds),
  };
};

/** Has a part be seen otherwise, or go by otherwise. */
export const withPart = (
  edit: ClipEdit,
  place: number,
  changes: Partial<ClipView & Pick<ClipPart, "speed">>,
): ClipEdit => {
  const next = replacePart(edit, place, changes);

  if (lengthOf(next) <= LONGEST_CLIP_SECONDS) return next;

  // A slower one is longer: what is too much goes from its end
  const part = next.parts[place]!;

  return replacePart(next, place, {
    untilSeconds: secondsIn(part, roomFor(next, place), edit.kills),
  });
};

/** Whether there is enough on both sides of a moment to cut there. */
export const canSplit = (
  { parts }: ClipEdit,
  { place, seconds }: ClipPlace,
): boolean => {
  const { fromSeconds, untilSeconds } = parts[place]!;

  return (
    seconds - fromSeconds >= SHORTEST_SECONDS &&
    untilSeconds - seconds >= SHORTEST_SECONDS
  );
};

/** Cuts a part in two, which go on as one until either is changed. */
export const split = (edit: ClipEdit, at: ClipPlace): ClipEdit => {
  if (!canSplit(edit, at)) return edit;

  const { parts, texts } = edit;
  const { place, seconds } = at;
  const part = parts[place]!;
  const id = nextId(parts);

  return {
    ...edit,
    parts: parts.toSpliced(
      place,
      1,
      { ...part, untilSeconds: seconds },
      { ...part, id, fromSeconds: seconds },
    ),
    texts: texts.map((text) =>
      text.part === part.id && text.seconds >= seconds
        ? { ...text, part: id }
        : text,
    ),
  };
};

/** Whether a part can be shown once more, or it would be too long. */
export const canRepeat = (edit: ClipEdit, place: number): boolean =>
  lengthOf(edit) + lengthOfPart(edit.parts[place]!, edit.kills) <=
  LONGEST_CLIP_SECONDS;

/** Shows a part once more, right after it. */
export const repeated = (edit: ClipEdit, place: number): ClipEdit =>
  canRepeat(edit, place)
    ? {
        ...edit,
        parts: edit.parts.toSpliced(place + 1, 0, {
          ...edit.parts[place]!,
          id: nextId(edit.parts),
        }),
      }
    : edit;

/** Takes a part out, and what is written on it. One always stays. */
export const without = (edit: ClipEdit, place: number): ClipEdit => {
  const { parts, texts } = edit;

  if (parts.length < 2) return edit;

  const { id } = parts[place]!;

  return {
    ...edit,
    parts: parts.toSpliced(place, 1),
    texts: texts.filter((text) => text.part !== id),
  };
};
