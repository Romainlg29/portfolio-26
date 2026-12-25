import type { Steerpoint } from "../../sensors";

/** What the keypad answers to a line that was entered. */
export type Answer = {
  /** At most as long as the foot of the wide screen */
  words: string;
  steerpoint?: Steerpoint;
};

const MOST_KILOMETERS = 200;
const FULL_CIRCLE = 360;
/** Bearing, a dash, then kilometres: 045-60, or 45-7.5 */
const STEERPOINT = /^(\d{1,3})-(\d{1,3}(?:\.\d)?)$/;

/** Entered by whoever tries them, or knows their dates. */
const DATES: ReadonlyMap<string, string> = new Map([
  ["1903", "12 seconds, 37 metres. It fits in this hangar."],
  ["1964", "22 December: the SR-71 flies. Still not caught."],
  ["1969", "2 March: Concorde flies. We then chose to go slower."],
  ["404", "Steerpoint not found. You have seen this one before."],
]);

const readSteerpoint = (bearing: string, kilometers: string): Answer => {
  const bearingDegrees = Number(bearing);
  const rangeKilometers = Number(kilometers);

  if (bearingDegrees > FULL_CIRCLE) return { words: "A bearing ends at 360" };
  if (rangeKilometers === 0 || rangeKilometers > MOST_KILOMETERS) {
    return { words: `A steerpoint is 1 to ${MOST_KILOMETERS} km away` };
  }

  return {
    words: `Steerpoint set: ${bearing.padStart(3, "0")}°, ${rangeKilometers} km`,
    steerpoint: {
      bearingDegrees: bearingDegrees % FULL_CIRCLE,
      rangeMeters: rangeKilometers * 1000,
    },
  };
};

/** What a line means to the jet. */
export const answerTo = (line: string): Answer => {
  const [, bearing, kilometers] = STEERPOINT.exec(line) ?? [];

  if (bearing !== undefined && kilometers !== undefined) {
    return readSteerpoint(bearing, kilometers);
  }

  return {
    words: DATES.get(line) ?? "Enter bearing-kilometres, as 045-60",
  };
};

/** Which kind of answer it was, for who counts them: a date by itself. */
export const answerKindOf = (words: string): string => {
  for (const [code, answer] of DATES) if (answer === words) return code;

  return words.startsWith("Steerpoint set") ? "steerpoint" : "other";
};
