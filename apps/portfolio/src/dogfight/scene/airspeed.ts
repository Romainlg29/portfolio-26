import { Flight } from "@aeronautic/core";
import { Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";
import type { OwnJet } from "../flight/OwnJet";

/** A mild, moist day by the sea: a hard turn fogs, a gentle one does not. */
const RELATIVE_HUMIDITY = 0.4;

const turned = new Quaternion();
const through = new Vector3();
const values = {
  throttle: 0,
  loadFactor: 1,
  altitudeMeters: 0,
  airspeedMetersPerSecond: 0,
  angleOfAttackRadians: 0,
  sideslipRadians: 0,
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

/** @hot */
export const writeFlight = (
  flight: Flight,
  { attitude, velocity, position, throttle, loadFactor, surfaces }: ShownJet,
): void => {
  // As the jet has it: nose along -z, its right along x
  through.copy(velocity).applyQuaternion(turned.copy(attitude).invert());

  const speed = through.length();

  values.throttle = throttle;
  values.loadFactor = loadFactor;
  values.altitudeMeters = Math.max(position.y, 0);
  values.airspeedMetersPerSecond = speed;
  values.angleOfAttackRadians = Math.atan2(-through.y, -through.z);
  values.sideslipRadians = Math.asin(through.x / Math.max(speed, 1));
  putSurfaces(values, surfaces);
  flight.set(values);
};
