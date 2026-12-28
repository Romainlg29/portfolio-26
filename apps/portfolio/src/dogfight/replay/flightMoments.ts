import { seatOf, type Who } from "../combat/seats";
import type { FlightHeader } from "../flights/readHeader";
import type { Side } from "../net/messages";
import type { Loss } from "./roster";
import type { Launch } from "./useFlightReplay";

const STEPS_PER_SECOND = 60;
/** Rounds hit in bursts, and flares go in salvos: each is told of as one. */
const SAME_WITHIN_SECONDS = 2;

/** The hit that a jet was lost by is not told of beside the loss. */
const WITH_LOSS_SECONDS = 0.3;

/** Something that happened in a flight, in seconds from its start. */
export type FlightMoment = {
  type: "launch" | "hit" | "loss" | "decoys";
  seconds: number;
  /** Whose doing it was, where that is known */
  by: Who | null;
  /** Whom it was done to */
  on: Who | null;
  weapon: string | null;
  /** Of a launch: which one, until when it flew, and whether it hit */
  missile: number | null;
  untilSeconds: number;
  hasHit: boolean;
};

type FlightEvent = FlightHeader["events"][number][1];
type Told = Pick<FlightMoment, "type"> & Partial<FlightMoment>;

/** Where a flight's own words are taken from. */
export type Telling = {
  events: FlightHeader["events"];
  /** The visitor's */
  side: Side;
  startSeconds: number;
  endSeconds: number;
  /** Who was lost as it ended */
  lost: readonly Who[];
};

const readEvent = (event: FlightEvent, side: Side): Told | null => {
  const seatOr = (named: Side | null | undefined): Who | null =>
    named ? seatOf(named, side) : null;
  const { weapon = null } = event;

  switch (event.type) {
    case "launched": {
      return {
        type: "launch",
        by: seatOr(event.by),
        weapon,
        missile: event.missile ?? null,
      };
    }
    case "hit": {
      return { type: "hit", on: seatOr(event.on), weapon };
    }
    case "decoyReleased":
    case "chaffReleased": {
      return { type: "decoys", by: seatOr(event.by) };
    }
    case "targetDowned": {
      return { type: "loss", by: "own", on: "foe" };
    }
    case "downed": {
      return { type: "loss", by: seatOr(event.by), on: seatOr(event.side) };
    }
    default: {
      return null;
    }
  }
};

/** Whether one is the same burst or salvo as another, a little later. */
const isSame = (one: FlightMoment, next: FlightMoment): boolean =>
  one.type === next.type &&
  one.by === next.by &&
  one.on === next.on &&
  one.weapon === next.weapon &&
  (next.type === "decoys" || next.weapon === "gun") &&
  next.seconds - one.untilSeconds < SAME_WITHIN_SECONDS;

/** Has each missile end when it did. */
const endLaunches = (
  moments: readonly FlightMoment[],
  { events, startSeconds, endSeconds }: Telling,
): readonly FlightMoment[] => {
  const ends = new Map(
    events.flatMap(([step, { type, missile, hasHit = false }]) =>
      type === "missileEnded" && missile !== undefined
        ? [
            [
              missile,
              { untilSeconds: step / STEPS_PER_SECOND - startSeconds, hasHit },
            ] as const,
          ]
        : [],
    ),
  );
  /** The one that ended the flight is not told of any more */
  const last = moments.findLast(
    ({ type, weapon }) => type === "hit" && weapon !== "gun",
  );
  const isLast = (moment: FlightMoment): boolean =>
    last !== undefined &&
    endSeconds - last.seconds < SAME_WITHIN_SECONDS &&
    moment.weapon === last.weapon &&
    moment.by !== last.on;

  return moments.map((moment) => {
    const { type, missile } = moment;

    if (type !== "launch" || missile === null) return moment;

    return {
      ...moment,
      untilSeconds: endSeconds,
      hasHit: isLast(moment),
      ...ends.get(missile),
    };
  });
};

const withoutLastHits = (
  moments: readonly FlightMoment[],
): readonly FlightMoment[] => {
  const losses = moments.filter(({ type }) => type === "loss");

  return moments.filter(
    ({ type, on, untilSeconds }) =>
      type !== "hit" ||
      !losses.some(
        (loss) =>
          loss.on === on &&
          Math.abs(loss.seconds - untilSeconds) < WITH_LOSS_SECONDS,
      ),
  );
};

/** Reads all that happened in a flight from what its recording says of itself. */
export const readMoments = (telling: Telling): readonly FlightMoment[] => {
  const { events, side, startSeconds, endSeconds, lost } = telling;
  const moments: FlightMoment[] = [];
  const add = (told: Told, seconds: number): void => {
    const moment: FlightMoment = {
      by: null,
      on: null,
      weapon: null,
      missile: null,
      hasHit: false,
      ...told,
      seconds,
      untilSeconds: seconds,
    };
    const before = moments.findLast((one) => isSame(one, moment));

    if (before) before.untilSeconds = seconds;
    else moments.push(moment);
  };

  for (const [step, event] of events) {
    const told = readEvent(event, side);
    const seconds = step / STEPS_PER_SECOND - startSeconds;

    if (told) add(told, Math.min(Math.max(seconds, 0), endSeconds));
  }
  for (const who of lost) {
    const isTold = moments.some(
      ({ type, on }) => type === "loss" && on === who,
    );

    const wasHit = moments.some(
      ({ type, on, untilSeconds }) =>
        type === "hit" &&
        on === who &&
        endSeconds - untilSeconds < SAME_WITHIN_SECONDS,
    );
    // Only a fight between two ends with a loss that nothing else tells of
    const by = who === "own" ? "foe" : "own";

    if (!isTold) {
      add({ type: "loss", on: who, by: wasHit ? by : null }, endSeconds);
    }
  }

  return withoutLastHits(endLaunches(moments, telling));
};

/** Each missile that left, when, and whose it is. */
export const launchesOf = (
  moments: readonly FlightMoment[],
): readonly Launch[] =>
  moments.flatMap(({ type, missile, seconds, by }) =>
    type === "launch" && missile !== null
      ? [{ missile, seconds, by: by ?? "foe" }]
      : [],
  );

/** When jets were lost. */
export const killsOf = (moments: readonly FlightMoment[]): readonly number[] =>
  moments.flatMap(({ type, seconds }) => (type === "loss" ? [seconds] : []));

/** Who was lost among many, in the order that it happened. */
export const lossesOf = (moments: readonly FlightMoment[]): readonly Loss[] =>
  moments.flatMap(({ type, seconds, on, by }) =>
    type === "loss" && on !== null ? [{ seconds, who: on, by }] : [],
  );

/** What is worth going to: flares go all the time. */
export const isLandmark = ({ type }: FlightMoment): boolean =>
  type !== "decoys";
