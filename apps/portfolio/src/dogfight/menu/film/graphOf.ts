import { Vector3 } from "three";
import {
  type FlightTracks,
  type JetTrack,
  PLACES_A_SECOND,
} from "../../replay/FlightTracks";
import type { Graph } from "../../replay/useFilmOptions";
import type { FilmedJet } from "../../replay/useFlightReplay";

/** A finer line is not to be seen on a bar of any width. */
const MOST_POINTS = 600;

export type Line = { team: FilmedJet["team"]; who: string; path: string };

const one = new Vector3();
const other = new Vector3();

/** Of a jet at a place of its flight, or null where it was not there. */
const valueAt = (
  track: JetTrack,
  place: number,
  { graph, tracks }: { graph: Graph; tracks: FlightTracks },
): number | null => {
  if (!track.isAt(place)) return null;
  if (graph === "speed") return track.speeds[place - track.from] ?? null;
  if (graph === "load") return track.loads[place - track.from] ?? null;

  track.write(one, place);
  if (graph === "height") return one.y;

  let least = Infinity;

  for (const next of tracks.jets.values()) {
    if (next === track || !next.isAt(place)) continue;

    least = Math.min(least, next.write(other, place).distanceTo(one));
  }

  return Number.isFinite(least) ? least : null;
};

/**
 * Draws a line for each jet, on a square of one by one: from the left the time,
 * and up from the least to the most that any of them had.
 */
export const graphOf = (
  tracks: FlightTracks,
  jets: readonly FilmedJet[],
  { graph, endSeconds }: { graph: Graph; endSeconds: number },
): readonly Line[] => {
  const places = Math.floor(endSeconds * PLACES_A_SECOND);
  const step = Math.max(Math.ceil(places / MOST_POINTS), 1);
  const lines = jets.flatMap(({ who, team }) => {
    const track = tracks.jets.get(who);

    if (!track) return [];

    const values = Array.from(
      { length: Math.floor(places / step) + 1 },
      (_none, i) => valueAt(track, i * step, { graph, tracks }),
    );

    return [{ who, team, values }];
  });
  // How far two are apart is the same for both
  const drawn = graph === "distance" ? lines.slice(0, 1) : lines;
  const known = drawn.flatMap(({ values }) =>
    values.filter((value) => value !== null),
  );
  const least = Math.min(...known);
  const range = Math.max(Math.max(...known) - least, 1e-6);

  return drawn.map(({ who, team, values }) => {
    let path = "";
    let isDown = false;

    for (const [i, value] of values.entries()) {
      if (value === null) {
        isDown = false;
        continue;
      }

      const x = ((i * step) / PLACES_A_SECOND / endSeconds).toFixed(4);
      const y = (1 - (value - least) / range).toFixed(4);

      path += `${isDown ? "L" : "M"}${x} ${y}`;
      isDown = true;
    }

    return { who, team, path };
  });
};
