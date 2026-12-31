import type { Who } from "../../combat/seats";
import type { FlightMoment } from "../../replay/flightMoments";
import type { NumberName } from "../../replay/FilmNumbers";
import type { Graph } from "../../replay/useFilmOptions";
import { describeLength } from "../flightWords";
import type { FilmedJet, Team } from "../../replay/roster";
import type { OpenFlight, Shot, Sight } from "../../replay/useFlightReplay";

export const SHOT_WORDS: Readonly<
  Record<Shot, { name: string; title: string }>
> = {
  auto: { name: "Director", title: "Goes to the action by itself" },
  chase: { name: "Behind", title: "Behind what is followed" },
  cinematic: { name: "Duel", title: "Both jets in one picture" },
  orbit: {
    name: "Orbit",
    title: "Drag the picture to turn, scroll or pinch to zoom",
  },
  tail: { name: "Tail", title: "On the tail. Drag to look round" },
  nose: { name: "Nose", title: "What the pilot sees. Drag to look round" },
  flyby: { name: "Fly-by", title: "Beside the way, as the jet comes by" },
  above: { name: "Above", title: "All jets from high above" },
  free: {
    name: "Free",
    title: "Fly it with W, A, S, D, Q and E, or two fingers",
  },
};

export const SIGHT_WORDS: Readonly<Record<Sight, string>> = {
  eyes: "Normal",
  night: "Night vision",
  thermal: "Thermal",
};

export const NUMBER_WORDS: Readonly<Record<NumberName, string>> = {
  speed: "Speed",
  height: "Height",
  load: "Load",
  range: "Range",
};

export const GRAPH_WORDS: Readonly<Record<Graph, string>> = {
  height: "Height",
  speed: "Speed",
  load: "G load",
  distance: "Distance",
};

const WEAPONS: ReadonlyMap<string | null, string> = new Map([
  ["longRange", "long range missile"],
  ["shortRange", "short range missile"],
  ["gun", "gun"],
]);

const nameOf = (who: Who | null, jets: readonly FilmedJet[]): string =>
  jets.find((jet) => jet.who === who)?.callsign ?? "Somebody";

const launchOf = (
  missile: number | null,
  { moments }: Pick<OpenFlight, "moments">,
): FlightMoment | undefined =>
  missile === null
    ? undefined
    : moments.find((moment) => moment.missile === missile);

/** What a missile goes by: whoever launched it. */
export const nameMissile = (
  missile: number | null,
  flight: Pick<OpenFlight, "moments" | "jets">,
): string => {
  const by = launchOf(missile, flight)?.by ?? null;

  if (by === null) return "Missile";

  return by === "own" ? "Your missile" : `${nameOf(by, flight.jets)}'s missile`;
};

const RANGES: ReadonlyMap<string | null, string> = new Map([
  ["longRange", "Long range"],
  ["shortRange", "Short range"],
]);

/** Tells a missile from the others of the same jet. */
export const describeMissile = (
  missile: number,
  flight: Pick<OpenFlight, "moments">,
): string | undefined => {
  const launch = launchOf(missile, flight);

  if (!launch) return undefined;

  return `${RANGES.get(launch.weapon) ?? "Fired"} at ${describeLength(launch.seconds)}`;
};

/** Whose moment it is: of a hit and a loss, of the jet that it befell. */
export const teamOf = (
  { type, by, on }: FlightMoment,
  jets: readonly FilmedJet[],
): Team => {
  const who = type === "launch" || type === "decoys" ? by : on;

  return jets.find((jet) => jet.who === who)?.team ?? "foe";
};

/** Says what happened, as a commentator would. */
export const tellMoment = (
  { type, by, on, weapon }: FlightMoment,
  jets: readonly FilmedJet[],
): string => {
  const doer = nameOf(by, jets);
  const other = nameOf(on, jets);
  const arm = WEAPONS.get(weapon) ?? "weapon";

  switch (type) {
    case "launch": {
      return `${doer} fired a ${arm}`;
    }
    case "hit": {
      return `${other} hit by a ${arm}`;
    }
    case "loss": {
      return by === null || by === on
        ? `${other} went down`
        : `${doer} shot ${other === "You" ? "you" : other} down`;
    }
    case "decoys": {
      return `${doer} let flares go`;
    }
  }
};
