import type { Contact } from "./contacts";

/** Two straight legs and the turns between them, to the right. */
export type Racetrack = {
  /** The middle of it */
  eastMeters: number;
  northMeters: number;
  /** Which way the first leg goes, clockwise from north */
  headingDegrees: number;
  legMeters: number;
  radiusMeters: number;
  /** How far along it the recording starts */
  startMeters: number;
};

type Place = Pick<Contact, "eastMeters" | "northMeters" | "headingDegrees">;

const TURN = 360;

/** Somewhere along a track, along its first leg and to the right of it. */
const placeAlong = (
  { legMeters, radiusMeters }: Racetrack,
  alongMeters: number,
): { ahead: number; right: number; turnedRadians: number } => {
  const half = legMeters / 2;
  const arc = Math.PI * radiusMeters;

  if (alongMeters < legMeters) {
    return {
      ahead: alongMeters - half,
      right: -radiusMeters,
      turnedRadians: 0,
    };
  }
  if (alongMeters < legMeters + arc) {
    const turned = (alongMeters - legMeters) / radiusMeters;

    return {
      ahead: half + radiusMeters * Math.sin(turned),
      right: -radiusMeters * Math.cos(turned),
      turnedRadians: turned,
    };
  }

  // The way back is the way there, turned half round
  const back = placeAlong(
    { legMeters, radiusMeters } as Racetrack,
    alongMeters - legMeters - arc,
  );

  return {
    ahead: -back.ahead,
    right: -back.right,
    turnedRadians: back.turnedRadians + Math.PI,
  };
};

/** Where something that flies a racetrack is, after some metres of it. */
export const flyRacetrack = (track: Racetrack, flownMeters: number): Place => {
  const lap = 2 * (track.legMeters + Math.PI * track.radiusMeters);
  const along = (((track.startMeters + flownMeters) % lap) + lap) % lap;
  const { ahead, right, turnedRadians } = placeAlong(track, along);
  const heading = (track.headingDegrees * Math.PI) / 180;
  const degrees = track.headingDegrees + (turnedRadians * 180) / Math.PI;

  return {
    eastMeters:
      track.eastMeters + ahead * Math.sin(heading) + right * Math.cos(heading),
    northMeters:
      track.northMeters + ahead * Math.cos(heading) - right * Math.sin(heading),
    headingDegrees: ((degrees % TURN) + TURN) % TURN,
  };
};
