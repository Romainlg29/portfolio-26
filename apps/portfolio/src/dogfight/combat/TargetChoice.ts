import { Vector3 } from "three";
import type { Sensors, SensorTrack } from "../net/messages";

/** Presses so near each other go through the jets, and start over after it. */
const RUN_SECONDS = 4;

const way = new Vector3();

/**
 * The track of whom the pilot goes for. A server from before one could choose
 * has a single one, and does not say so.
 */
export const trackOfTarget = ({
  tracks,
  targetId,
}: Pick<Sensors, "tracks" | "targetId">): SensorTrack | undefined =>
  tracks.find(({ id }) => id === targetId) ?? tracks[0];

const isSeen = ({ sources }: SensorTrack): boolean => sources.length > 0;

/** The one with the least of something, those that are seen now before others. */
const least = (
  tracks: readonly SensorTrack[],
  measure: (track: SensorTrack) => number,
): SensorTrack | null => {
  let best: SensorTrack | null = null;

  for (const track of tracks) {
    const isBetter =
      best === null ||
      (isSeen(track) === isSeen(best)
        ? measure(track) < measure(best)
        : isSeen(track));

    if (isBetter) best = track;
  }

  return best;
};

/**
 * Which jet a press goes over to: by where the pilot looks, and never by an
 * order that nobody can see. Missiles are no tracks here.
 */
export class TargetChoice {
  /** Those that a run of presses has been at, the last one at the end */
  protected readonly _passed = new Set<number>();
  /** The last one asked for, which the next view may not have yet */
  protected _asked: number | null = null;
  protected _secondsLeft = 0;

  reset(): void {
    this._passed.clear();
    this._asked = null;
    this._secondsLeft = 0;
  }

  /** @hot */
  advance(seconds: number): void {
    if (this._secondsLeft <= 0) return;

    this._secondsLeft -= seconds;
    if (this._secondsLeft <= 0) this.reset();
  }

  /**
   * The one nearest to where the pilot looks that is not the target. The next
   * press goes farther out, and round again in the same order after the last.
   */
  next(
    tracks: readonly SensorTrack[],
    { targetId, look }: { targetId: number | null; look: Readonly<Vector3> },
  ): number | null {
    const now = this._asked ?? targetId;

    if (now !== null) this._pass(now);

    const chosen =
      least(
        tracks.filter(({ id }) => !this._passed.has(id)),
        ({ direction }) => way.fromArray(direction).angleTo(look),
      )?.id ?? this._longestPassed(tracks);

    if (chosen === null || chosen === now) return null;

    this._asked = chosen;
    this._secondsLeft = RUN_SECONDS;

    return chosen;
  }

  /** The one nearest to the jet, of those that have a range. */
  nearest(tracks: readonly SensorTrack[]): number | null {
    this.reset();

    return (
      least(
        tracks.filter(({ rangeMeters }) => rangeMeters !== null),
        ({ rangeMeters }) => rangeMeters!,
      )?.id ?? null
    );
  }

  /** Puts one at the end of those that had their turn. */
  protected _pass(id: number): void {
    this._passed.delete(id);
    this._passed.add(id);
  }

  protected _longestPassed(tracks: readonly SensorTrack[]): number | null {
    for (const id of this._passed) {
      if (tracks.some((track) => track.id === id)) return id;
    }

    return null;
  }
}
