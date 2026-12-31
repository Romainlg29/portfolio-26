import type { FlightMoment } from "../replay/flightMoments";
import type { FilmedJet } from "../replay/roster";
import type { Span } from "../replay/slowMotion";
import type { OpenFlight } from "../replay/useFlightReplay";
import {
  type ClipEdit,
  type ClipPart,
  elapsedAt,
  lengthOf,
  nextId,
  placeAt,
} from "./clipEdit";

export const FACES = ["clean", "loud", "outline", "plate", "hud"] as const;
export const ENTRANCES = ["none", "fade", "rise", "pop", "type"] as const;
export const COLORS = [
  "#ffffff",
  "#ffd60a",
  "#ff5230",
  "#9dffb0",
  "#6cc7ff",
  "#0b0d10",
] as const;

export type TextFace = (typeof FACES)[number];
export type TextEntrance = (typeof ENTRANCES)[number];
export type TextColor = (typeof COLORS)[number];

/** How words are written. */
export type TextLook = {
  face: TextFace;
  color: TextColor;
  entrance: TextEntrance;
  /** Of the usual size */
  size: number;
  /** Its middle, as shares of the picture */
  x: number;
  y: number;
};

/** Words on a clip. They belong to a part of it, and to a second of the flight. */
export type ClipText = TextLook & {
  id: number;
  part: number;
  seconds: number;
  /** As it is watched */
  length: number;
  words: string;
  /** Small, over them */
  over: string | null;
  /** The loss that they tell of: only seen while that is */
  kill: number | null;
};

/** One that is seen just now, since when and for how long still. */
export type ShownText = { text: ClipText; since: number; left: number };

export const TITLE_ID = 1;
export const SHORTEST_TEXT_SECONDS = 0.5;
const TITLE_SECONDS = 2.8;
/** Worked out there and back, a moment is not quite the same. */
const NEARLY = 0.005;
/** Once the flash is over. */
const AFTER_KILL_SECONDS = 0.35;
const KILL_SECONDS = 3.2;
const NEW_SECONDS = 3;
/** The missile ends as the jet does, or a frame beside it. */
const WITH_KILL_SECONDS = 0.3;

const WEAPONS: ReadonlyMap<string | null, string> = new Map([
  ["longRange", "Long range missile"],
  ["shortRange", "Short range missile"],
  ["gun", "Gun"],
]);

const weaponOf = (
  { seconds, by, weapon }: FlightMoment,
  moments: readonly FlightMoment[],
): string | null => {
  const missile = moments.find(
    (one) =>
      one.type === "launch" &&
      one.hasHit &&
      one.by === by &&
      Math.abs(one.untilSeconds - seconds) < WITH_KILL_SECONDS,
  );

  return WEAPONS.get(weapon ?? missile?.weapon ?? null) ?? null;
};

/** Says it for somebody who did not fly: "you" would be whoever watches. */
const describeKill = (
  { by, on }: FlightMoment,
  jets: readonly FilmedJet[],
): string => {
  const nameOf = (who: FlightMoment["by"]): string =>
    jets.find((jet) => jet.who === who)?.callsign ?? "Jet";

  if (on === "own") {
    return by === null || by === on ? "Down" : `Shot down by ${nameOf(by)}`;
  }
  if (by === null || by === on) return `${nameOf(on)} went down`;

  return by === "own"
    ? `${nameOf(on)} shot down`
    : `${nameOf(by)} shot ${nameOf(on)} down`;
};

export const titleText = (
  { id, fromSeconds }: ClipPart,
  words: string,
  look: TextLook,
): ClipText => ({
  ...look,
  // The first picture of a video stands for it, so the title is in it
  entrance: "none",
  id: TITLE_ID,
  part: id,
  seconds: fromSeconds,
  length: TITLE_SECONDS,
  words,
  over: null,
  kill: null,
});

/** What there is to say of each loss, whether it is in the part by now or not. */
export const killTexts = (
  edit: ClipEdit,
  part: ClipPart,
  { moments, jets }: Pick<OpenFlight, "moments" | "jets">,
  look: TextLook,
): readonly ClipText[] =>
  moments
    .filter(
      ({ type, seconds }) => type === "loss" && edit.kills.includes(seconds),
    )
    .map((loss, i) => ({
      ...look,
      // The title keeps its own
      id: Math.max(nextId(edit.texts), TITLE_ID + 1) + i,
      part: part.id,
      seconds: loss.seconds,
      length: KILL_SECONDS,
      words: describeKill(loss, jets),
      over: weaponOf(loss, moments),
      kill: loss.seconds,
    }));

/** When words are seen in the clip, or null if what they tell of is not in it. */
export const spanOf = (edit: ClipEdit, text: ClipText): Span | null => {
  const place = edit.parts.findIndex(({ id }) => id === text.part);
  const part = edit.parts[place];

  if (!part) return null;

  const { seconds, kill, length } = text;
  const isOut = seconds < part.fromSeconds || seconds > part.untilSeconds;

  if (kill !== null && isOut) return null;

  const start = elapsedAt(edit, { place, seconds });
  const from = start + (kill === null ? 0 : AFTER_KILL_SECONDS);
  const until = Math.min(from + length, lengthOf(edit));

  return until > from ? { from, until } : null;
};

/** All that is to be read at a moment of the clip. */
export const textsAt = (
  edit: ClipEdit,
  elapsed: number,
): readonly ShownText[] =>
  edit.texts.flatMap((text) => {
    const span = spanOf(edit, text);

    if (!span || elapsed < span.from - NEARLY || elapsed >= span.until) {
      return [];
    }

    const since = Math.max(elapsed - span.from, 0);

    return [{ text, since, left: span.until - elapsed }];
  });

export const withText = (
  edit: ClipEdit,
  id: number,
  changes: Partial<ClipText>,
): ClipEdit => ({
  ...edit,
  texts: edit.texts.map((text) =>
    text.id === id ? { ...text, ...changes } : text,
  ),
});

export const withoutText = (edit: ClipEdit, id: number): ClipEdit => ({
  ...edit,
  texts: edit.texts.filter((text) => text.id !== id),
});

/** Has words begin at another moment. Those of a loss are then as any others. */
export const moveText = (
  edit: ClipEdit,
  id: number,
  elapsed: number,
): ClipEdit => {
  const most = lengthOf(edit) - SHORTEST_TEXT_SECONDS;
  const { place, seconds } = placeAt(
    edit,
    Math.min(Math.max(elapsed, 0), most),
  );

  return withText(edit, id, {
    part: edit.parts[place]!.id,
    seconds,
    kill: null,
  });
};

/** Writes something new from a moment on. */
export const addText = (
  edit: ClipEdit,
  elapsed: number,
  look: TextLook,
): { edit: ClipEdit; id: number } => {
  const id = Math.max(nextId(edit.texts), TITLE_ID + 1);
  const start = Math.min(elapsed, lengthOf(edit) - SHORTEST_TEXT_SECONDS);
  const { place, seconds } = placeAt(edit, Math.max(start, 0));
  const text: ClipText = {
    ...look,
    id,
    part: edit.parts[place]!.id,
    seconds,
    length: NEW_SECONDS,
    words: "Your text",
    over: null,
    kill: null,
  };

  return { edit: { ...edit, texts: [...edit.texts, text] }, id };
};
