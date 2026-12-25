import type { AirPicture, Allegiance, Contact, ContactKind } from "./contacts";
import { flyRacetrack, type Racetrack } from "./racetrack";

type Player = {
  id: string;
  kind: ContactKind;
  allegiance: Allegiance;
  altitudeMeters: number;
  metersPerSecond: number;
  track: Racetrack;
};

const track = (
  [eastMeters, northMeters]: readonly [number, number],
  headingDegrees: number,
  [legMeters, radiusMeters]: readonly [number, number],
  startMeters = 0,
): Racetrack => ({
  eastMeters,
  northMeters,
  headingDegrees,
  legMeters,
  radiusMeters,
  startMeters,
});

/** Who takes part: two pairs of fighters, and what stands behind each. */
const PLAYERS: readonly Player[] = [
  {
    id: "01",
    kind: "fighter",
    allegiance: "hostile",
    altitudeMeters: 9600,
    metersPerSecond: 270,
    track: track([6000, 58_000], 180, [36_000, 5000], 6000),
  },
  {
    id: "02",
    kind: "fighter",
    allegiance: "hostile",
    altitudeMeters: 8900,
    metersPerSecond: 270,
    track: track([16_000, 63_000], 180, [36_000, 5000], 6000),
  },
  {
    id: "03",
    kind: "earlyWarning",
    allegiance: "hostile",
    altitudeMeters: 9100,
    metersPerSecond: 190,
    track: track([-12_000, 138_000], 90, [50_000, 7000]),
  },
  {
    id: "04",
    kind: "fighter",
    allegiance: "friendly",
    altitudeMeters: 7600,
    metersPerSecond: 240,
    track: track([-17_000, 27_000], 20, [16_000, 4000], 3000),
  },
  {
    id: "05",
    kind: "tanker",
    allegiance: "friendly",
    altitudeMeters: 6700,
    metersPerSecond: 200,
    track: track([-46_000, -14_000], 0, [40_000, 7000]),
  },
  {
    id: "06",
    kind: "helicopter",
    allegiance: "unknown",
    altitudeMeters: 450,
    metersPerSecond: 62,
    track: track([9000, 15_000], 100, [7000, 1200]),
  },
  {
    id: "07",
    kind: "bomber",
    allegiance: "hostile",
    altitudeMeters: 11_200,
    metersPerSecond: 235,
    track: track([44_000, 92_000], 215, [44_000, 9000], 9000),
  },
];

/** A ground radar, which stays where it is. */
const GROUND_RADAR: Contact = {
  id: "08",
  kind: "groundRadar",
  allegiance: "hostile",
  eastMeters: 61_000,
  northMeters: 74_000,
  altitudeMeters: 0,
  headingDegrees: 0,
  metersPerSecond: 0,
};

const LAUNCH_EVERY_SECONDS = 150;
const FIRST_LAUNCH_SECONDS = 95;
/** How long its motor and what is left of its speed last. */
const FLIGHT_SECONDS = 48;
/** How near it comes before it runs out: it was never meant to arrive. */
const LEAST_SHARE = 0.04;

const fly = (player: Player, seconds: number): Contact => {
  const { track: path, ...rest } = player;

  return { ...rest, ...flyRacetrack(path, player.metersPerSecond * seconds) };
};

/** The missile the first fighter launches now and then, straight at the jet. */
const missileAt = (seconds: number): Contact | null => {
  const sinceFirst = seconds - FIRST_LAUNCH_SECONDS;
  const flown = sinceFirst % LAUNCH_EVERY_SECONDS;

  if (sinceFirst < 0 || flown >= FLIGHT_SECONDS) return null;

  const from = fly(PLAYERS[0]!, seconds - flown);
  const left = 1 - (flown / FLIGHT_SECONDS) * (1 - LEAST_SHARE);
  const { eastMeters: east, northMeters: north } = from;
  const heading = (Math.atan2(-east, -north) * 180) / Math.PI;

  return {
    id: "09",
    kind: "missile",
    allegiance: "hostile",
    eastMeters: east * left,
    northMeters: north * left,
    altitudeMeters: from.altitudeMeters * left,
    headingDegrees: (heading + 360) % 360,
    metersPerSecond:
      (Math.hypot(east, north) * (1 - LEAST_SHARE)) / FLIGHT_SECONDS,
  };
};

/**
 * An exercise for a jet in the air: the same for the same second, and without
 * an end. In the hangar nothing of it is shown.
 */
export const exercise: AirPicture = {
  contactsAt: (seconds) => {
    const missile = missileAt(seconds);
    const flying = PLAYERS.map((player) => fly(player, seconds));

    return [...flying, GROUND_RADAR, ...(missile ? [missile] : [])];
  },
};
