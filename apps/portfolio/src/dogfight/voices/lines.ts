/*
 * What each line says is in `tools/voices/lines.json`, by the same numbers. They are
 * recorded from it into `public/voices`, one file for each line and voice.
 */

/** A call of the plane's own. */
export type PlaneLine = `P${number}`;

/**
 * What an instructor says in the school: before a lesson (B), in it (M), of how it
 * went (F) and as they fly themselves (D).
 */
export type InstructorLine = `${"B" | "D" | "F" | "M"}${number}`;

export type Line = PlaneLine | InstructorLine;

export const PLANE = {
  missile: "P01",
  pullUp: "P02",
  turnBack: "P03",
  tracked: "P04",
  gearForgotten: "P37",
  sinkRate: "P38",
  overspeed: "P39",
  gearOverspeed: "P40",
  bayOverspeed: "P41",
  shoot: "P21",
  hit: "P22",
  missed: "P23",
  gunEmpty: "P24",
  missilesOut: "P25",
  flaresOut: "P26",
  chaffOut: "P27",
  limiterOff: "P28",
  ready: "P33",
  serviced: "P50",
} as const satisfies Readonly<Record<string, PlaneLine>>;

/** Of each part of the helmet that passes its test, as `TESTS` has them. */
export const PLANE_TESTS = [
  "P29",
  "P30",
  "P31",
  "P32",
] as const satisfies readonly PlaneLine[];

/** Of the caution panel's lights, by what they say. The rest have a tone alone. */
const CAUTIONS: Readonly<Record<string, PlaneLine>> = {
  "L ENG FIRE warning": "P05",
  "R ENG FIRE warning": "P06",
  "FUEL FIRE warning": "P07",
  "HYD caution": "P08",
  "HYD warning": "P09",
  "FLT CTRL caution": "P10",
  "FLT CTRL warning": "P11",
  "FUEL LOW caution": "P12",
  "FUEL LOW warning": "P13",
  "FUEL caution": "P14",
  "L ENG caution": "P15",
  "R ENG caution": "P16",
  "RADAR caution": "P17",
  "IRST caution": "P18",
  "DAS caution": "P19",
  "AVIONICS caution": "P20",
  "ON BATTERY warning": "P34",
  "ENG ICE warning": "P35",
  "OXYGEN warning": "P36",
  "L OIL caution": "P42",
  "L OIL warning": "P43",
  "R OIL caution": "P44",
  "R OIL warning": "P45",
  "GEAR JAM caution": "P46",
  "GEAR LOST warning": "P47",
  "TYRE caution": "P48",
  "BAY DOOR caution": "P49",
};

export const lineOfCaution = (light: {
  word: string;
  level: string;
}): PlaneLine | null => CAUTIONS[`${light.word} ${light.level}`] ?? null;

/** Every line of the plane's, to have them at hand before they are needed. */
export const PLANE_LINES: readonly PlaneLine[] = [
  ...Object.values(PLANE),
  ...PLANE_TESTS,
  ...Object.values(CAUTIONS),
];

export const INSTRUCTOR = {
  flies: "D01",
  handsOver: "D02",
  passed: "F04",
  again: "F05",
  failed: "F06",
  nextChapter: "F07",
} as const satisfies Readonly<Record<string, InstructorLine>>;
