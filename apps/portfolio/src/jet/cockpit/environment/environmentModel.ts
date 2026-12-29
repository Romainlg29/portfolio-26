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
  /** 0 in the hangar */
  altitudeMeters: number;
  /** Where the knobs are, 0 to 1 */
  temperatureShare: number;
  flowShare: number;
  mixtureShare: number;
};

const HANGAR_CELSIUS = 14;
const HANGAR_KILOPASCALS = 101.3;
const COOLS_A_METER = 0.0065;
/** Over 11 km it gets no colder. */
const COLDEST_OUTSIDE_CELSIUS = -56.5;
/** What a cabin that holds its air feels of the height, as `systems.rs` has it. */
const CABIN_SHARE = 0.4;
/** The canopy mists from here on, and is white all over there. */
const MISTS_CELSIUS = -3;
const MISTED_CELSIUS = -15;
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

/** By the standard atmosphere. */
const kilopascalsAt = (altitudeMeters: number): number =>
  HANGAR_KILOPASCALS * (1 - 2.25577e-5 * altitudeMeters) ** 5.2559;

/** How much of the canopy is misted over, from 0 to 1. */
export const mistOn = (glassCelsius: number): number =>
  MathUtils.clamp(
    (MISTS_CELSIUS - glassCelsius) / (MISTS_CELSIUS - MISTED_CELSIUS),
    0,
    1,
  );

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
  const { isCooling, isCanopyOpen, isDefogging, altitudeMeters } = demand;
  const outsideCelsius = Math.max(
    HANGAR_CELSIUS - COOLS_A_METER * altitudeMeters,
    COLDEST_OUTSIDE_CELSIUS,
  );
  const kept = isCooling ? (isCanopyOpen ? KEPT_WHEN_OPEN : 1) : 0;
  const cabinCelsius = MathUtils.lerp(
    // Its computers keep an unheated cabin from getting as cold as the air
    (HANGAR_CELSIUS + outsideCelsius) / 2,
    cabinCelsiusAt(demand.temperatureShare),
    kept,
  );
  const isHeld = isCooling && demand.isPressurized && !isCanopyOpen;
  const isVented = isCooling && demand.isSuitVented;

  return {
    cabinCelsius,
    cabinKilopascals:
      kilopascalsAt(altitudeMeters * (isHeld ? CABIN_SHARE : 1)) +
      (isHeld ? CABIN_EXCESS_KILOPASCALS : 0),
    glassCelsius:
      (outsideCelsius + cabinCelsius) / 2 +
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
