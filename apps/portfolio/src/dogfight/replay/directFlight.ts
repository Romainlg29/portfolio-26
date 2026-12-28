import type { Who } from "../combat/seats";
import type { FlightMoment } from "./flightMoments";
import type { Angle, OpenFlight } from "./useFlightReplay";

/** What the director films from a moment on. */
export type Cut = {
  seconds: number;
  angle: Angle;
  jet: Who;
  /** Filmed in place of the jet, if it is in the air */
  missile: number | null;
};

type Scene = Omit<Cut, "seconds"> & { from: number; until: number };

/** Whoever launches is seen first, and then what they launched. */
const BEFORE_LAUNCH_SECONDS = 1.2;
const AFTER_LAUNCH_SECONDS = 0.6;
/** The camera stays where it hit. */
const AFTER_HIT_SECONDS = 2.2;
/** Of one that flies for longer only its start and its end are seen. */
const LONGEST_RIDE_SECONDS = 8;
const RIDE_SECONDS = 3.5;
/** Round a jet that is lost to a gun, or to the ground. */
const BEFORE_LOSS_SECONDS = 4;
const AFTER_LOSS_SECONDS = 3;
/** How long it looks at jets that only fly about. */
const IDLE_SECONDS = 7;
const SHORTEST_SECONDS = 1.5;

/** What it goes through meanwhile, and how often that is on the visitor. */
const IDLE_ANGLES: readonly Angle[] = [
  "chase",
  "cinematic",
  "flyby",
  "chase",
  "tail",
  "cinematic",
];

const rideOf = (launch: FlightMoment): readonly Scene[] => {
  const { seconds, untilSeconds, hasHit, missile } = launch;
  const jet = launch.by ?? "own";
  const ride = { angle: "chase", jet, missile } as const;
  const leaves = seconds + AFTER_LAUNCH_SECONDS;
  const start: Scene = {
    angle: "chase",
    jet,
    missile: null,
    from: seconds - BEFORE_LAUNCH_SECONDS,
    until: leaves,
  };

  if (!hasHit) {
    const until = Math.min(untilSeconds, leaves + RIDE_SECONDS);

    return [start, { ...ride, from: leaves, until }];
  }

  const until = untilSeconds + AFTER_HIT_SECONDS;

  if (untilSeconds - seconds <= LONGEST_RIDE_SECONDS) {
    return [start, { ...ride, from: leaves, until }];
  }

  return [
    start,
    { ...ride, from: leaves, until: leaves + RIDE_SECONDS },
    { ...ride, from: untilSeconds - RIDE_SECONDS, until },
  ];
};

const lossOf = ({ seconds, by, on }: FlightMoment): Scene => ({
  angle: "cinematic",
  jet: by ?? on ?? "own",
  missile: null,
  from: seconds - BEFORE_LOSS_SECONDS,
  until: seconds + AFTER_LOSS_SECONDS,
});

const isVisitors = ({ by, on }: FlightMoment): boolean =>
  by === "own" || on === "own";

/** All that is worth a scene, and what matters more is before the rest. */
const scenesOf = (all: readonly FlightMoment[]): readonly Scene[] => {
  const moments = [
    ...all.filter((moment) => isVisitors(moment)),
    ...all.filter((moment) => !isVisitors(moment)),
  ];
  const launches = moments.filter(({ type }) => type === "launch");
  const losses = moments.filter(({ type }) => type === "loss");

  return [
    ...launches
      .filter(({ hasHit }) => hasHit)
      .flatMap((launch) => rideOf(launch)),
    ...losses.map((loss) => lossOf(loss)),
    ...launches
      .filter(({ hasHit }) => !hasHit)
      .flatMap((launch) => rideOf(launch)),
  ];
};

/** Takes in each scene, until a better one begins, if there is none on yet. */
const chooseScenes = (
  moments: readonly FlightMoment[],
  endSeconds: number,
): readonly Scene[] => {
  const chosen: Scene[] = [];

  for (const scene of scenesOf(moments)) {
    const from = Math.max(scene.from, 0);
    const isTaken = chosen.some((one) => one.from <= from && one.until > from);
    const until = Math.min(
      scene.until,
      endSeconds,
      ...chosen.filter((one) => one.from > from).map((one) => one.from),
    );

    if (!isTaken && until - from >= SHORTEST_SECONDS) {
      chosen.push({ ...scene, from, until });
    }
  }

  return chosen.toSorted((one, other) => one.from - other.from);
};

/**
 * Every other scene without anything to see is on the visitor's own jet, for as
 * long as that flies.
 */
const jetAt = (count: number, flying: readonly Who[]): Who => {
  const others = flying.filter((who) => who !== "own");
  const isOwnTurn = count % 2 === 0 && flying.includes("own");

  if (isOwnTurn || others.length === 0) return "own";

  return others[Math.floor(count / 2) % others.length]!;
};

/**
 * Works out beforehand how a flight is filmed: what matters from near, and what
 * is between from one side and another. It is the same each time, so it is of no
 * matter from where one goes to a moment.
 */
export const directFlight = ({
  moments,
  jets,
  endSeconds,
}: Pick<OpenFlight, "moments" | "jets" | "endSeconds">): readonly Cut[] => {
  const cuts: Cut[] = [];
  let idle = 0;
  /** Between two, one that is lost ends it, or was a target that comes again */
  const losses =
    jets.length > 2 ? moments.filter(({ type }) => type === "loss") : [];
  const flyingAt = (seconds: number): readonly Who[] =>
    jets
      .map(({ who }) => who)
      .filter(
        (who) =>
          !losses.some((loss) => loss.on === who && loss.seconds <= seconds),
      );
  const fill = (from: number, until: number): void => {
    const seconds = until - from;

    // The scene before it goes on for so little
    if (seconds < SHORTEST_SECONDS && cuts.length > 0) return;

    const count = Math.max(Math.round(seconds / IDLE_SECONDS), 1);

    for (let i = 0; i < count; i += 1) {
      const start = from + (i * seconds) / count;

      cuts.push({
        seconds: start,
        angle: IDLE_ANGLES[idle % IDLE_ANGLES.length]!,
        jet: jetAt(idle, flyingAt(start)),
        missile: null,
      });
      idle += 1;
    }
  };
  let now = 0;

  for (const { from, until, ...filmed } of chooseScenes(moments, endSeconds)) {
    if (from > now) fill(now, from);
    cuts.push({ ...filmed, seconds: from });
    now = until;
  }
  if (now < endSeconds) fill(now, endSeconds);

  return cuts;
};

/**
 * The place of the cut that is on at a moment.
 * @hot
 */
export const cutAt = (cuts: readonly Cut[], seconds: number): number => {
  let place = 0;

  while (place < cuts.length - 1 && cuts[place + 1]!.seconds <= seconds) {
    place += 1;
  }

  return place;
};
