import type {
  ListedFlight,
  LocalFlight,
  ServerFlight,
  ShownFlight,
} from "./flight";

const MILLISECONDS = 1000;

/** The visitor flies as the first of the two whenever the page has the fight. */
export const listLocal = (flight: LocalFlight): ListedFlight => ({
  key: `local-${flight.id}`,
  mode: "training",
  side: "one",
  players: [],
  opponent: flight.opponent,
  paints: flight.paints,
  score: flight.score,
  ending: flight.ending,
  seconds: flight.seconds,
  endedAt: flight.endedAt,
  localId: flight.id,
  serverId: flight.uploadedAs,
  isShared: false,
});

export const listServer = ({
  id,
  ...flight
}: ServerFlight | ShownFlight): ListedFlight => ({
  ...flight,
  key: `server-${id}`,
  endedAt: flight.endedAt * MILLISECONDS,
  localId: null,
  serverId: id,
});

/** One list of both, the newest first. What was sent in is there only once. */
export const mergeFlights = (
  local: readonly LocalFlight[],
  server: readonly ServerFlight[],
): readonly ListedFlight[] => {
  const sent = new Set(local.map(({ uploadedAs }) => uploadedAs));
  const shared = new Set(
    server.filter(({ isShared }) => isShared).map(({ id }) => id),
  );

  return [
    ...local.map((flight) => ({
      ...listLocal(flight),
      // Only the server knows
      isShared: flight.uploadedAs !== null && shared.has(flight.uploadedAs),
    })),
    ...server
      .filter(({ id }) => !sent.has(id))
      .map((flight) => listServer(flight)),
  ].toSorted((one, other) => other.endedAt - one.endedAt);
};
