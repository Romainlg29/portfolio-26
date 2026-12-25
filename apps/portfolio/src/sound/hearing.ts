import type { Vector3Tuple } from "three";

/** Where the visitor's ears are, and the way they face, written in place. */
export type Listener = {
  position: Vector3Tuple;
  forward: Vector3Tuple;
  up: Vector3Tuple;
};

/** @hot */
export const metersTo = (
  { position }: Listener,
  place: Readonly<Vector3Tuple>,
): number => {
  const across = position[0] - place[0];
  const up = position[1] - place[1];
  const along = position[2] - place[2];

  return Math.sqrt(across * across + up * up + along * along);
};

/** As near as this, nothing gets louder. */
const HALL_METERS = 9;

/**
 * How much of a source the hall gives back. It is much the same everywhere in
 * the hall, while the source itself fades with the distance: far from it, the
 * hall is most of what is heard.
 * @hot
 */
export const hallShare = (meters: number): number =>
  0.45 + 0.55 * (meters / (meters + HALL_METERS));

/** The low of an engine goes all ways, and fills the hall: it fades slowly. */
const RUMBLE_METERS = 8;

/** @hot */
export const rumbleShare = (meters: number): number =>
  RUMBLE_METERS / (RUMBLE_METERS + meters);

/**
 * Of the height of a jet's noise, what is heard from some side of it: all of
 * it behind, and a dull part of it from ahead.
 * @param nozzle Its exit, which blows towards +z
 * @hot
 */
export const roarBrightness = (
  listener: Listener,
  nozzle: Readonly<Vector3Tuple>,
): number => {
  const meters = Math.max(metersTo(listener, nozzle), 0.001);
  const behind = (listener.position[2] - nozzle[2]) / meters;

  return 0.3 + 0.7 * Math.min(1, Math.max(0, (behind + 0.6) / 1.1));
};

/** Of the canopy's travel, what lets all of the hangar in. */
const CLEAR_OPENING = 0.6;
const SHUT_HERTZ = 520;
const OPEN_HERTZ = 20_000;
/** What the shell carries of the engines into the seat. */
const SHUT_LEVEL = 0.65;

export type Cabin = { cutoffHertz: number; level: number };

/**
 * What the cockpit lets through of the hangar.
 * @param canopyShare How far the canopy is open, 0 to 1
 * @hot
 */
export const hearThroughCanopy = (
  cabin: Cabin,
  isInCockpit: boolean,
  canopyShare: number,
): void => {
  const open = isInCockpit ? Math.min(1, canopyShare / CLEAR_OPENING) : 1;

  // By octaves, as an ear counts them
  cabin.cutoffHertz = SHUT_HERTZ * (OPEN_HERTZ / SHUT_HERTZ) ** open;
  cabin.level = SHUT_LEVEL + (1 - SHUT_LEVEL) * open;
};
