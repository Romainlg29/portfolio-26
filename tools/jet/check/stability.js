// The aircraft measured off the model and flown for a minute, with no fin

import { isAirframe } from "./model.js";

const FRAME_SECONDS = 1 / 60;
const FLIGHT_SECONDS = 60;
const CALM_SECONDS = 10;
const MASS_KILOGRAMS = 20_000;
const NOZZLE_RADIUS_METERS = 0.29;
const DEGREES = 180 / Math.PI;
const GIMBAL = { pitchRadians: 4 / DEGREES, yawRadians: 9.5 / DEGREES };
const PLACE = { position: [0, 3000, 0], airspeedMetersPerSecond: 220, throttle: 0.8 };

/** Never more than a twentieth of the stick, and it comes back to the middle. */
const SMALL_INPUT = 0.05;

const LIMITS = { slipDegrees: 4, alphaDegrees: 14, bankDegrees: 60, loadFactor: 2.5, calmDegreesPerSecond: 0.5 };

/** A stick nudged each way about every axis, then let go. */
const stickAt = (seconds) => {
  if (seconds > FLIGHT_SECONDS - CALM_SECONDS) return { pitch: 0, roll: 0, yaw: 0 };

  const nudge = (period, phase) => {
    const share = ((seconds + phase) % period) / period;

    if (share < 0.12) return SMALL_INPUT;

    return share >= 0.5 && share < 0.62 ? -SMALL_INPUT : 0;
  };

  return { pitch: nudge(11, 0), roll: nudge(13, 4), yaw: nudge(17, 8) };
};

const measure = ({ controls, flightModel }, model) =>
  flightModel.measureShape(model.scene, {
    filter: isAirframe,
    surfaces: controls.findSurfaces(model.scene),
  });

const engineAt = ({ THREE }, model, side) => {
  const node = model.nodes.get(`FX_Exhaust_${side}`);

  return node
    ? new THREE.Vector3().setFromMatrixPosition(node.matrixWorld).toArray()
    : [side === "L" ? -0.75 : 0.75, 0.05, 7];
};

const buildFrom = (libraries, model, shape, options) =>
  libraries.flightModel.buildAircraft(shape, {
    massKilograms: MASS_KILOGRAMS,
    engines: ["L", "R"].map((side) => ({
      settings: libraries.afterburner.resolveAfterburnerParams({
        nozzleRadiusMeters: NOZZLE_RADIUS_METERS,
      }),
      at: engineAt(libraries, model, side),
      vectoring: options.isVectoring ? GIMBAL : undefined,
    })),
    control: options.control,
  });

const attitudeOf = ({ THREE }, simulation, body) => {
  simulation.pose(body);

  const angles = new THREE.Euler().setFromQuaternion(body.quaternion, "YXZ");

  return { bank: -angles.z * DEGREES, altitudeMeters: body.position.y };
};

/** Fly it, and keep the worst of everything. */
const fly = (libraries, aircraft, throttle) => {
  const { core, flightModel, THREE } = libraries;
  const simulation = new flightModel.FlightModel({ aircraft });
  const flight = new core.Flight();
  const body = new THREE.Object3D();
  const worst = { slip: 0, alpha: 0, bank: 0, load: 0, calm: 0, lostAfter: null };

  simulation.place({ ...PLACE, throttle });

  for (let frame = 0; frame < FLIGHT_SECONDS / FRAME_SECONDS; frame++) {
    const seconds = frame * FRAME_SECONDS;

    simulation.input({ ...stickAt(seconds), throttle });
    simulation.update(FRAME_SECONDS);
    simulation.write(flight);

    const { values } = flight;
    const { bank } = attitudeOf(libraries, simulation, body);
    const turning = Math.hypot(
      values.rollRateRadiansPerSecond,
      values.pitchRateRadiansPerSecond,
      values.yawRateRadiansPerSecond,
    );

    if (!Number.isFinite(turning + bank + values.sideslipRadians)) {
      return { ...worst, lostAfter: seconds, isLost: true };
    }

    worst.slip = Math.max(worst.slip, Math.abs(values.sideslipRadians * DEGREES));
    worst.alpha = Math.max(worst.alpha, Math.abs(values.angleOfAttackRadians * DEGREES));
    worst.bank = Math.max(worst.bank, Math.abs(bank));
    worst.load = Math.max(worst.load, Math.abs(values.loadFactor));

    // Settled again, with a second or two to do it in
    if (seconds > FLIGHT_SECONDS - CALM_SECONDS / 2) worst.calm = Math.max(worst.calm, turning * DEGREES);
    if (worst.slip > 30 && worst.lostAfter === null) worst.lostAfter = seconds;
  }

  return worst;
};

const problemsOf = (label, worst) => {
  if (worst.isLost) return [`${label}: the numbers blow up after ${worst.lostAfter.toFixed(1)} s`];
  if (worst.lostAfter !== null) {
    return [`${label}: it swaps ends, past 30° of slip after ${worst.lostAfter.toFixed(1)} s`];
  }

  return [
    [worst.slip, LIMITS.slipDegrees, "° of slip"],
    [worst.alpha, LIMITS.alphaDegrees, "° of angle of attack"],
    [worst.bank, LIMITS.bankDegrees, "° of bank"],
    [worst.load, LIMITS.loadFactor, " g"],
    [worst.calm, LIMITS.calmDegreesPerSecond, "°/s still, stick let go"],
  ]
    .filter(([value, most]) => value > most)
    .map(([value, , unit]) => `${label}: ${value.toFixed(1)}${unit}`);
};

/**
 * Fly a level's aircraft. What only a finless aircraft would fail is a note,
 * not a problem: it is the flight model's to answer.
 * @param {object} libraries
 * @param {import("./model.js").Model} model
 */
export const checkStability = (libraries, model) => {
  const shape = measure(libraries, model);
  const flown = (label, options, throttle) =>
    problemsOf(
      label,
      fly(libraries, buildFrom(libraries, model, shape, options), throttle),
    );
  const { airframe } = shape.wing;
  const problems = flown("fly-by-wire, vectoring", { isVectoring: true }, 0.8);
  const isHeld = problems.length === 0;
  const notes = [
    ...flown("engines at idle, vectoring", { isVectoring: true }, 0),
    ...flown("nozzles fixed", { isVectoring: false }, 0.8),
    ...flown("direct controls, no fly-by-wire", { isVectoring: true, control: "direct" }, 0.8),
  ];

  if (shape.fins) {
    problems.push(
      `a fin ${shape.fins.heightMeters.toFixed(2)} m high is measured where there is none`,
    );
  }

  if (!shape.controls.some(({ kind }) => kind === "elevon")) problems.push("no elevon is measured");

  return {
    problems,
    notes,
    shape,
    summary: `span ${airframe.spanMeters.toFixed(2)} m, ${isHeld ? "" : "un"}stable on the nozzles, ${notes.length} notes`,
  };
};
