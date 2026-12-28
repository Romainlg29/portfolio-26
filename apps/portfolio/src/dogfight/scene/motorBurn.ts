import type { MissileMotorSettings } from "@aeronautic/contrails";
import type { SeenMissile } from "../net/messages";

type Kind = SeenMissile["kind"];

type Motor = {
  propellantKilograms: number;
  boost: { newtons: number; seconds: number };
  /** A weaker burn that follows, or none */
  sustain: { newtons: number; seconds: number };
  nozzleDiameterMeters: number;
};

/**
 * As in `crates/combat/src/missile.rs`, but for the nozzles. When a motor lights
 * and is out is told by `isBurning`; this says how much it burns meanwhile.
 */
const MOTORS: Readonly<Record<Kind, Motor>> = {
  aam_long_range: {
    propellantKilograms: 55,
    boost: { newtons: 25_000, seconds: 4 },
    sustain: { newtons: 7000, seconds: 5 },
    nozzleDiameterMeters: 0.14,
  },
  aam_short_range: {
    propellantKilograms: 27,
    boost: { newtons: 23_500, seconds: 2.8 },
    sustain: { newtons: 0, seconds: 0 },
    nozzleDiameterMeters: 0.1,
  },
};

/**
 * How much longer than it burns aeronautic is told: the server says when it is
 * out. No longer than that, for a trail's puffs are spread over all of its burn,
 * and too far apart they are a string of balls.
 */
const SPARE_SECONDS = 0.5;

/** What aeronautic is to be told of a burn. It burns the more the harder it pushes. */
const settingsOf = (
  { propellantKilograms, boost, sustain, nozzleDiameterMeters }: Motor,
  newtons: number,
): MissileMotorSettings => {
  const push =
    boost.newtons * boost.seconds + sustain.newtons * sustain.seconds;
  const burnSeconds = boost.seconds + sustain.seconds + SPARE_SECONDS;

  return {
    propellant: "aluminized",
    propellantKilograms: (propellantKilograms * newtons * burnSeconds) / push,
    burnSeconds,
    thrustNewtons: newtons,
    nozzleDiameterMeters,
  };
};

const phasesOf = (motor: Motor) => {
  const boost = settingsOf(motor, motor.boost.newtons);
  const { newtons } = motor.sustain;

  return {
    boost,
    boostSeconds: motor.boost.seconds,
    sustain: newtons > 0 ? settingsOf(motor, newtons) : boost,
  };
};

const PHASES = {
  aam_long_range: phasesOf(MOTORS.aam_long_range),
  aam_short_range: phasesOf(MOTORS.aam_short_range),
} as const;

/**
 * What a missile's motor burns, so many seconds after it lit.
 * @hot
 */
export const motorOf = (
  kind: Kind,
  burningSeconds: number,
): MissileMotorSettings => {
  const { boost, boostSeconds, sustain } = PHASES[kind];

  return burningSeconds < boostSeconds ? boost : sustain;
};
