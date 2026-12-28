import { Quaternion, Vector3 } from "three";
import { expect, it } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { createFlight, writeFlight } from "@/dogfight/scene/airspeed";

const NOSE_UP = 0.2;

const fly = (
  velocity: Vector3,
  altitudeMeters = 3000,
  wind = new Vector3(),
) => {
  const jet = new ShownJet();
  const flight = createFlight();

  jet.position.set(0, altitudeMeters, 0);
  jet.velocity.copy(velocity);
  jet.wind.copy(wind);
  jet.attitude.copy(
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), NOSE_UP),
  );
  writeFlight(flight, jet);

  return flight.values;
};

it("tells the air from below a raised nose", () => {
  const { angleOfAttackRadians, sideslipRadians, airspeedMetersPerSecond } =
    fly(new Vector3(0, 0, -200));

  expect(angleOfAttackRadians).toBeCloseTo(NOSE_UP);
  expect(sideslipRadians).toBeCloseTo(0);
  expect(airspeedMetersPerSecond).toBeCloseTo(200);
});

it("tells the air from the right when it slides there", () => {
  expect(fly(new Vector3(20, 0, -200)).sideslipRadians).toBeGreaterThan(0.05);
});

it("goes by the air, which a wind carries along", () => {
  const { sideslipRadians, airspeedMetersPerSecond } = fly(
    new Vector3(20, 0, -200),
    3000,
    new Vector3(20, 0, 10),
  );

  expect(sideslipRadians).toBeCloseTo(0);
  expect(airspeedMetersPerSecond).toBeCloseTo(210);
});

it("makes no nonsense of a jet that stands still", () => {
  const { angleOfAttackRadians, sideslipRadians } = fly(new Vector3());

  expect(Number.isFinite(angleOfAttackRadians)).toBe(true);
  expect(Number.isFinite(sideslipRadians)).toBe(true);
});

it("has moister air over the sea and under the ceiling than between", () => {
  const humidityAt = (altitudeMeters: number) =>
    fly(new Vector3(0, 0, -200), altitudeMeters).relativeHumidity;

  expect(humidityAt(50)).toBeGreaterThan(humidityAt(3000));
  expect(humidityAt(11_000)).toBeGreaterThan(humidityAt(3000));
  expect(humidityAt(11_000)).toBeLessThan(1);
});
