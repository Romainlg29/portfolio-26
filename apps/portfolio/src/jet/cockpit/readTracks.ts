import {
  type Emitter,
  exercise,
  isOnWheels,
  missileWarning,
  RADAR_REACH_DEGREES,
  recording,
  type Sighting,
  type Track,
  tracksAt,
} from "../sensors";
import { usePower } from "../power";
import { isWorking } from "./heldSwitches";
import { flyingSeat } from "./seat";

type Reading = {
  seconds: number;
  isRadarOn: boolean;
  tracks: readonly Track[];
};

let last: Reading = { seconds: Number.NaN, isRadarOn: false, tracks: [] };

/**
 * Whether the radar sweeps: let to, with more than the battery's power. In
 * flight it is as the fight has it.
 */
export const isRadarOn = (): boolean => {
  const mode = flyingSeat()?.readRadar();

  if (mode) return mode === "search" || mode === "track";

  return isWorking("radar") && usePower.getState().isMainPowered;
};

const NOTHING: readonly Track[] = [];

/**
 * What the jet's sensors see now, worked out once for a moment. In its hangar
 * there is no one round it to see, and none is made up.
 */
export const readTracks = (): readonly Track[] => {
  const seat = flyingSeat();

  if (seat) return seat.readTracks();
  if (isOnWheels()) return NOTHING;

  const { seconds } = recording;
  const isSweeping = isRadarOn();

  if (last.seconds !== seconds || last.isRadarOn !== isSweeping) {
    last = {
      seconds,
      isRadarOn: isSweeping,
      tracks: tracksAt(exercise, seconds, isSweeping),
    };
  }

  return last.tracks;
};

/** What is known by its direction only: the exercise has no such thing. */
export const readSightings = (): readonly Sighting[] =>
  flyingSeat()?.readSightings() ?? [];

/** The radars that are heard, or null where it is the exercise's tracks. */
export const readEmitters = (): readonly Emitter[] | null =>
  flyingSeat()?.readEmitters() ?? null;

/** How far off the nose the radar sees, each way, in whole degrees. */
export const radarReach = (): number => {
  const reach = Math.round(flyingSeat()?.readRadarReach() ?? 0);

  return reach > 0 ? reach : RADAR_REACH_DEGREES;
};

/** A missile that comes: how far it is, and when it is here, once known. */
export type Incoming = {
  bearingDegrees: number;
  range: { meters: number; seconds: number } | null;
  /** Whether its motor still pushes it, where that can be told */
  isBurning: boolean | null;
  /** Which way to turn, to put it on the beam */
  turn: "left" | "right";
};

/** The missile to answer first: the nearest known, or else one that is seen. */
export const readIncoming = (): Incoming | null => {
  const known = missileWarning(readTracks());

  if (known) {
    const { track, secondsLeft, turn } = known;

    return {
      bearingDegrees: track.bearingDegrees,
      range: { meters: track.rangeMeters, seconds: secondsLeft },
      isBurning: null,
      turn,
    };
  }

  const seen = readSightings().find(({ kind }) => kind === "missile");

  return seen
    ? {
        bearingDegrees: seen.bearingDegrees,
        range: null,
        isBurning: seen.isBurning,
        turn: seen.bearingDegrees > 0 ? "left" : "right",
      }
    : null;
};
