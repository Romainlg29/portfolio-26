import { Flight } from "@aeronautic/core";
import { Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";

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
};

/** How a jet moves through the air, for all of aeronautic's effects on it. */
export const createFlight = (): Flight =>
  new Flight({ gear: 0, throttle: 0, relativeHumidity: RELATIVE_HUMIDITY });

/** @hot */
export const writeFlight = (
  flight: Flight,
  { attitude, velocity, position, throttle, loadFactor }: ShownJet,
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
  flight.set(values);
};
