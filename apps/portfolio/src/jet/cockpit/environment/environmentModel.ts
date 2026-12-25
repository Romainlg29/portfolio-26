import { MathUtils } from "three";

/** What the pilot breathes and sits in, as the jet measures it. */
export type Environment = {
  cabinCelsius: number;
  cabinKilopascals: number;
  /** Of the canopy's inside, which mists when it is colder than the breath */
  glassCelsius: number;
  suitCelsius: number;
  oxygenLitersPerMinute: number;
  /** Oxygen in what is breathed */
  oxygenPercent: number;
};

/** What the switches ask of it, and what the jet has to give. */
export type EnvironmentDemand = {
  /** Whether the air conditioning runs: it is on, and has current and air */
  isCooling: boolean;
  isCanopyOpen: boolean;
  isPressurized: boolean;
  isDefogging: boolean;
  isSuitVented: boolean;
  isOxygenSupplied: boolean;
  isOxygenEmergency: boolean;
  /** Where the knobs are, 0 to 1 */
  temperatureShare: number;
  flowShare: number;
  mixtureShare: number;
};

const HANGAR_CELSIUS = 14;
const HANGAR_KILOPASCALS = 101.3;
/** What a shut cabin holds over the air outside, on the ground. */
const CABIN_EXCESS_KILOPASCALS = 3.4;
const COLDEST_CELSIUS = 16;
const WARMEST_CELSIUS = 28;
/** Of the air conditioning's work, what stays under a raised canopy. */
const KEPT_WHEN_OPEN = 0.3;
const DEFOG_CELSIUS = 16;
/** Under a suit, over the cabin: with its fan, and without. */
const SUIT_CELSIUS = 9;
const VENTED_SUIT_CELSIUS = 3;
const AIR_OXYGEN_PERCENT = 21;
const LEAST_LITERS_PER_MINUTE = 6;
const MOST_LITERS_PER_MINUTE = 24;
const EMERGENCY_LITERS_PER_MINUTE = 45;

/** In how long each has gone two thirds of its way. */
const SECONDS: Readonly<Record<keyof Environment, number>> = {
  cabinCelsius: 14,
  cabinKilopascals: 4,
  glassCelsius: 9,
  suitCelsius: 11,
  oxygenLitersPerMinute: 1.2,
  oxygenPercent: 3,
};
/** Nearer than this no dial shows a difference. */
const THERE = 0.04;

const NAMES = Object.keys(SECONDS) as (keyof Environment)[];

export const cabinCelsiusAt = (share: number): number =>
  MathUtils.lerp(COLDEST_CELSIUS, WARMEST_CELSIUS, share);

export const oxygenPercentAt = (share: number): number =>
  MathUtils.lerp(AIR_OXYGEN_PERCENT, 100, share);

const oxygenFlow = (demand: EnvironmentDemand): number => {
  if (!demand.isOxygenSupplied) return 0;
  if (demand.isOxygenEmergency) return EMERGENCY_LITERS_PER_MINUTE;

  return MathUtils.lerp(
    LEAST_LITERS_PER_MINUTE,
    MOST_LITERS_PER_MINUTE,
    demand.flowShare,
  );
};

const oxygenShare = (demand: EnvironmentDemand): number => {
  if (!demand.isOxygenSupplied) return AIR_OXYGEN_PERCENT;

  return demand.isOxygenEmergency ? 100 : oxygenPercentAt(demand.mixtureShare);
};

/** Where everything comes to, left alone. */
export const settledEnvironment = (demand: EnvironmentDemand): Environment => {
  const { isCooling, isCanopyOpen, isDefogging } = demand;
  const kept = isCooling ? (isCanopyOpen ? KEPT_WHEN_OPEN : 1) : 0;
  const cabinCelsius = MathUtils.lerp(
    HANGAR_CELSIUS,
    cabinCelsiusAt(demand.temperatureShare),
    kept,
  );
  const isHeld = isCooling && demand.isPressurized && !isCanopyOpen;
  const isVented = isCooling && demand.isSuitVented;

  return {
    cabinCelsius,
    cabinKilopascals:
      HANGAR_KILOPASCALS + (isHeld ? CABIN_EXCESS_KILOPASCALS : 0),
    glassCelsius:
      (HANGAR_CELSIUS + cabinCelsius) / 2 +
      (isDefogging ? DEFOG_CELSIUS : 0) * kept,
    suitCelsius: cabinCelsius + (isVented ? VENTED_SUIT_CELSIUS : SUIT_CELSIUS),
    oxygenLitersPerMinute: oxygenFlow(demand),
    oxygenPercent: oxygenShare(demand),
  };
};

/**
 * What it has come to after some time.
 * @returns The same object once there is nothing left to settle
 */
export const stepEnvironment = (
  now: Environment,
  goal: Environment,
  seconds: number,
): Environment => {
  if (NAMES.every((name) => now[name] === goal[name])) return now;

  const next = { ...now };

  for (const name of NAMES) {
    const left = (now[name] - goal[name]) * Math.exp(-seconds / SECONDS[name]);

    next[name] = Math.abs(left) < THERE ? goal[name] : goal[name] + left;
  }

  return next;
};
