import { Flight } from "@aeronautic/core";
import { Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";
import type { OwnJet } from "../flight/OwnJet";

/** A mild, moist day by the sea: a hard turn fogs, a gentle one does not. */
const RELATIVE_HUMIDITY = 0.4;
/** Just over the sea it is moister: enough for a cone near the speed of sound. */
const SEA_HUMIDITY = 0.62;
const SEA_AIR_UP_TO_METERS = 400;
const SEA_AIR_GONE_METERS = 1500;
/** And under the ceiling, for what freezes there to last. */
const HIGH_HUMIDITY = 0.62;
const MOISTENS_FROM_METERS = 8000;
const MOISTENS_TO_METERS = 10_000;

const turned = new Quaternion();
const through = new Vector3();
const values = {
  throttle: 0,
  loadFactor: 1,
  altitudeMeters: 0,
  airspeedMetersPerSecond: 0,
  angleOfAttackRadians: 0,
  sideslipRadians: 0,
  relativeHumidity: RELATIVE_HUMIDITY,
  pitch: 0,
  roll: 0,
  yaw: 0,
  airbrake: 0,
};
const moved = {
  angleOfAttackRadians: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  airbrake: 0,
};

const air = {
  altitudeMeters: 0,
  airspeedMetersPerSecond: 0,
  relativeHumidity: RELATIVE_HUMIDITY,
};

/** @hot */
const shareBetween = (value: number, from: number, to: number): number =>
  Math.min(Math.max((value - from) / (to - from), 0), 1);

/** @hot */
const humidityAt = (altitudeMeters: number): number =>
  RELATIVE_HUMIDITY +
  (SEA_HUMIDITY - RELATIVE_HUMIDITY) *
    shareBetween(altitudeMeters, SEA_AIR_GONE_METERS, SEA_AIR_UP_TO_METERS) +
  (HIGH_HUMIDITY - RELATIVE_HUMIDITY) *
    shareBetween(altitudeMeters, MOISTENS_FROM_METERS, MOISTENS_TO_METERS);

/** How a jet moves through the air, for all of aeronautic's effects on it. */
export const createFlight = (): Flight =>
  new Flight({ gear: 0, throttle: 0, relativeHumidity: RELATIVE_HUMIDITY });

/**
 * Where the flight computer has the surfaces, in place of the pilot's controls:
 * those are what aeronautic moves a jet's surfaces and nozzles by.
 * @hot
 */
const putSurfaces = (
  target: typeof moved,
  surfaces: ShownJet["surfaces"],
): void => {
  target.pitch = surfaces.x;
  target.roll = surfaces.y;
  target.yaw = surfaces.z;
  target.airbrake = surfaces.w;
};

/**
 * Only what moves on the wings, for the jet that is seen from its own seat.
 * @hot
 */
export const writeSurfaces = (
  flight: Flight,
  {
    surfaces,
    angleOfAttackRadians,
  }: Pick<OwnJet, "surfaces" | "angleOfAttackRadians">,
): void => {
  putSurfaces(moved, surfaces);
  moved.angleOfAttackRadians = angleOfAttackRadians;
  flight.set(moved);
};

/**
 * Only the air that something flies through, and how fast.
 * @hot
 */
export const writeAir = (
  flight: Flight,
  height: number,
  airspeedMetersPerSecond: number,
): void => {
  air.altitudeMeters = Math.max(height, 0);
  air.airspeedMetersPerSecond = airspeedMetersPerSecond;
  air.relativeHumidity = humidityAt(air.altitudeMeters);
  flight.set(air);
};

/** @hot */
export const writeFlight = (flight: Flight, jet: ShownJet): void => {
  const { attitude, velocity, wind, position } = jet;
  const { throttle, loadFactor, surfaces } = jet;

  // As the jet has it: nose along -z, its right along x
  through
    .subVectors(velocity, wind)
    .applyQuaternion(turned.copy(attitude).invert());

  const speed = through.length();

  values.throttle = throttle;
  values.loadFactor = loadFactor;
  values.altitudeMeters = Math.max(position.y, 0);
  values.relativeHumidity = humidityAt(values.altitudeMeters);
  values.airspeedMetersPerSecond = speed;
  values.angleOfAttackRadians = Math.atan2(-through.y, -through.z);
  values.sideslipRadians = Math.asin(through.x / Math.max(speed, 1));
  putSurfaces(values, surfaces);
  flight.set(values);
};
