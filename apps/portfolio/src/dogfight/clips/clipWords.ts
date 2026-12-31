import type { FlightMoment } from "../replay/flightMoments";
import type { FilmedJet } from "../replay/roster";
import type { OpenFlight } from "../replay/useFlightReplay";
import { type ClipEdit, elapsedAt } from "./clipEdit";
import type { ClipStyle } from "./useClipStyle";

/** Words of a clip, from and until when they are seen in it. */
export type ClipCaption = {
  from: number;
  until: number;
  words: string;
  /** Small, over them */
  over: string | null;
};

/** What is written at a moment, and how far it has come in, up to 1. */
export type ShownCaption = Pick<ClipCaption, "words" | "over"> & {
  share: number;
};

const TITLE_SECONDS = 2.8;
/** Once the flash is over. */
const AFTER_KILL_SECONDS = 0.35;
const KILL_SECONDS = 3.2;
const FADES_SECONDS = 0.35;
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

/** All that is written in a clip, by its own clock. What comes later is on top. */
export const captionsOf = (
  edit: ClipEdit,
  {
    hasTitle,
    hasKills,
    motion,
  }: Pick<ClipStyle, "hasTitle" | "hasKills" | "motion">,
  { moments, jets }: Pick<OpenFlight, "moments" | "jets">,
): readonly ClipCaption[] => {
  const words = edit.title.trim();
  const title: ClipCaption[] =
    hasTitle && words !== ""
      ? [{ from: 0, until: TITLE_SECONDS, words, over: null }]
      : [];

  if (!hasKills) return title;

  const { fromSeconds, untilSeconds, kills } = edit;
  const losses = moments.filter(
    ({ type, seconds }) =>
      type === "loss" &&
      kills.includes(seconds) &&
      seconds >= fromSeconds &&
      seconds <= untilSeconds,
  );

  return [
    ...title,
    ...losses.map((loss) => {
      const from = elapsedAt(edit, motion, loss.seconds) + AFTER_KILL_SECONDS;

      return {
        from,
        until: from + KILL_SECONDS,
        words: describeKill(loss, jets),
        over: weaponOf(loss, moments),
      };
    }),
  ];
};

/** What is to be read at a moment of the clip. */
export const captionAt = (
  captions: readonly ClipCaption[],
  seconds: number,
): ShownCaption | null => {
  const place = captions.findLastIndex(({ from }) => from <= seconds);
  const caption = captions[place];

  if (!caption || seconds >= caption.until) return null;

  const { from, words, over } = caption;
  // It makes way for the one after it
  const until = Math.min(caption.until, captions[place + 1]?.from ?? Infinity);
  // One that is there from the start is in the first picture, which stands for it
  const comes = from === 0 ? 1 : (seconds - from) / FADES_SECONDS;
  const goes = (until - seconds) / FADES_SECONDS;

  return { words, over, share: Math.max(Math.min(comes, goes, 1), 0) };
};

/** What is written of a clip at a moment of its flight. */
export const captionOf = (
  edit: ClipEdit,
  style: ClipStyle,
  flight: Pick<OpenFlight, "moments" | "jets">,
  seconds: number,
): ShownCaption | null =>
  captionAt(
    captionsOf(edit, style, flight),
    elapsedAt(edit, style.motion, seconds),
  );
