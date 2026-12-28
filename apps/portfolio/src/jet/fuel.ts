/** What the jet takes off with. */
export const FULL_FUEL_KILOGRAMS = 3000;

const GROUP = /\B(?=(\d{3})+$)/g;

/** As a gauge has it: no finer than the ten kilograms it can tell. */
export const inFuelKilograms = (kilograms: number): string =>
  String(Math.round(Math.max(kilograms, 0) / 10) * 10).replaceAll(GROUP, " ");
