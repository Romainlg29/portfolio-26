import type { EngineReadings } from "@/jet/TwinSpool";

/** What one engine sounds like now, written in place: levels, and hertz. */
export type EngineMix = {
  /** The fan's blades going by, and how loud their whine is */
  fanHertz: number;
  fanLevel: number;
  /** The compressor's behind it: the whine of a start */
  coreHertz: number;
  coreLevel: number;
  /** The saw of blades whose tips are past the speed of sound */
  buzzHertz: number;
  buzzLevel: number;
  /** The air drawn in */
  inletLevel: number;
  /** The jet tearing the air behind, and how high its noise goes */
  roarLevel: number;
  roarHertz: number;
  /** What is felt rather than heard */
  rumbleLevel: number;
  /** The shocks of the afterburner's flame */
  crackleLevel: number;
};

/** Turns a second of each shaft at its full speed, for an engine this size. */
const FAN_TURNS = 245;
const CORE_TURNS = 330;
const FAN_BLADES = 21;
/** Of the compressor, the stage that is heard the most */
const CORE_BLADES = 19;

/** Of its full speed, where the fan's tips reach that of sound. */
const SONIC_FAN = 0.72;
const IDLE_FAN = 0.27;
/** Slower than this a shaft is not heard. */
const LEAST_CORE = 0.03;

const ROAR_IDLE_HERTZ = 620;
const ROAR_MILITARY_HERTZ = 1900;
const ROAR_REHEAT_HERTZ = 3800;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

const mix = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

export const createEngineMix = (): EngineMix => ({
  fanHertz: 0,
  fanLevel: 0,
  coreHertz: 0,
  coreLevel: 0,
  buzzHertz: 0,
  buzzLevel: 0,
  inletLevel: 0,
  roarLevel: 0,
  roarHertz: ROAR_IDLE_HERTZ,
  rumbleLevel: 0,
  crackleLevel: 0,
});

/** Whether an engine turns fast enough to be heard. */
export const isHeard = ({ coreShare, fanShare }: EngineReadings): boolean =>
  coreShare > LEAST_CORE || fanShare > LEAST_CORE;

/**
 * What an engine's readings sound like. A jet's noise grows with a high power
 * of its speed: idle is nearly all whine, and full power nearly all roar.
 * @hot
 */
export const mixEngine = (readings: EngineReadings, sound: EngineMix): void => {
  const { coreShare, fanShare, reheatShare, exhaustKelvins } = readings;
  const isTurning = clamp((coreShare - LEAST_CORE) / 0.12);
  const push = clamp((fanShare - IDLE_FAN) / (1 - IDLE_FAN));
  const sonic = clamp((fanShare - SONIC_FAN) / (1 - SONIC_FAN));
  // The gas is what roars: a rotor cranked cold only blows
  const heat = clamp((exhaustKelvins - 330) / 400);
  const breath = clamp(fanShare / IDLE_FAN);

  sound.fanHertz = fanShare * FAN_TURNS * FAN_BLADES;
  sound.fanLevel = isTurning * mix(0.05, 0.085, push) * breath;
  sound.coreHertz = coreShare * CORE_TURNS * CORE_BLADES;
  sound.coreLevel = isTurning * mix(0.032, 0.018, push);
  sound.buzzHertz = fanShare * FAN_TURNS;
  sound.buzzLevel = 0.16 * sonic;
  sound.inletLevel = breath * mix(0.09, 0.42, push);

  sound.roarLevel =
    heat * breath * mix(0.18, 0.85, push ** 1.5) + 0.75 * reheatShare;
  sound.roarHertz =
    mix(ROAR_IDLE_HERTZ, ROAR_MILITARY_HERTZ, push) +
    (ROAR_REHEAT_HERTZ - ROAR_MILITARY_HERTZ) * reheatShare;
  sound.rumbleLevel =
    heat * breath * mix(0.115, 0.6, push ** 1.7) + 0.95 * reheatShare;
  sound.crackleLevel = 0.04 * push ** 4 + 1.1 * reheatShare ** 1.5;
};
