import {
  type Airframe,
  type Damage,
  ENGINES,
  isLost,
  systemOf,
} from "../combat/parts";
import { switchCautions } from "@/jet/cockpit/switchCautions";
import type { View } from "../net/messages";

/** One light of the caution panel, as a sensor aboard sets it. */
export type Caution = Readonly<{
  word: string;
  /** A warning asks for something at once, a caution to be kept in mind */
  level: "warning" | "caution";
  /** What is broken for good stays lit: only what can still get worse blinks */
  isBlinking: boolean;
}>;

/** How hard it has to burn for a sensor to tell. */
export const FIRE_SENSED = 0.05;
/** How fast fuel has to run out for the gauges to disagree. */
export const LEAK_SENSED = 0.25;
/** One of the two circuits runs out. */
const HYDRAULICS_LOW = 0.7;
const HYDRAULICS_GONE = 0.15;
const CONTROLS_WEAK = 0.7;
const CONTROLS_BAD = 0.25;
export const AVIONICS_WEAK = 0.5;
/** Of an engine's oil: too little pressure, and next to none. */
const OIL_LOW = 0.7;
const OIL_GONE = 0.2;
const LOW_FUEL_KILOGRAMS = 900;
const LEAST_FUEL_KILOGRAMS = 300;

const FIRE_WORDS = ["L ENG FIRE", "R ENG FIRE", "FUEL FIRE"] as const;
const OIL_WORDS = ["L OIL", "R OIL"] as const;
const ENGINE_WORDS = { leftEngine: "L ENG", rightEngine: "R ENG" } as const;

const warn = (word: string): Caution => ({
  word,
  level: "warning",
  isBlinking: true,
});

const caution = (word: string): Caution => ({
  word,
  level: "caution",
  isBlinking: false,
});

const hydraulicsRows = (damage: Damage): readonly Caution[] => {
  const share = systemOf(damage, "hydraulics");

  if (share <= HYDRAULICS_GONE) return [warn("HYD")];

  return share < HYDRAULICS_LOW ? [caution("HYD")] : [];
};

/** One that has stopped has no pressure either, and says so by itself. */
const oilRows = (airframe: Airframe, damage: Damage): readonly Caution[] =>
  ENGINES.flatMap((engine, index) => {
    const left = damage.oil[index]!;

    if (left >= OIL_LOW || isLost(airframe, engine)) return [];

    return [(left < OIL_GONE ? warn : caution)(OIL_WORDS[index]!)];
  });

/** The flight computer only knows that the jet does not answer as it should. */
const controlRows = (
  airframe: Airframe,
  damage: Damage,
): readonly Caution[] => {
  const hasLostWing =
    isLost(airframe, "leftWing") || isLost(airframe, "rightWing");
  const share = hasLostWing
    ? 0
    : Math.min(
        systemOf(damage, "leftElevon"),
        systemOf(damage, "rightElevon"),
        systemOf(damage, "rudders"),
        systemOf(damage, "avionics"),
      );

  if (share < CONTROLS_BAD) {
    return [{ word: "FLT CTRL", level: "warning", isBlinking: false }];
  }

  return share < CONTROLS_WEAK ? [caution("FLT CTRL")] : [];
};

/** No sensor names a leak: the gauges fall, or do not agree. */
const fuelRows = (
  damage: Damage,
  fuelKilograms: number | undefined,
): readonly Caution[] => {
  const kilograms = fuelKilograms ?? Infinity;

  if (kilograms < LEAST_FUEL_KILOGRAMS) return [warn("FUEL LOW")];
  if (kilograms < LOW_FUEL_KILOGRAMS) return [caution("FUEL LOW")];

  return damage.leaks.some((leak) => leak >= LEAK_SENSED)
    ? [caution("FUEL")]
    : [];
};

const byUrgency = (rows: readonly Caution[]): readonly Caution[] => [
  ...rows.filter(({ level }) => level === "warning"),
  ...rows.filter(({ level }) => level === "caution"),
];

/**
 * What the caution panel of the visitor's own jet shows, the most urgent
 * first. It is all that they are told: never of a hit, nor of the other jet.
 * @param fuelKilograms What is left. Unknown from an older server
 */
export const cautionsOf = (
  airframe: Airframe,
  damage: Damage,
  fuelKilograms?: number,
): readonly Caution[] => {
  const isDry = fuelKilograms !== undefined && fuelKilograms <= 0;
  const avionics = systemOf(damage, "avionics");
  const hasLostNose = isLost(airframe, "nose");
  const rows = [
    ...FIRE_WORDS.flatMap((word, index) =>
      damage.fires[index]! >= FIRE_SENSED ? [warn(word)] : [],
    ),
    ...hydraulicsRows(damage),
    ...oilRows(airframe, damage),
    ...controlRows(airframe, damage),
    ...fuelRows(damage, fuelKilograms),
    ...ENGINES.filter((engine) => isDry || isLost(airframe, engine)).map(
      (engine) => caution(ENGINE_WORDS[engine]),
    ),
    ...(hasLostNose || avionics <= 0 ? [caution("RADAR")] : []),
    ...(hasLostNose ? [caution("IRST")] : []),
    ...(avionics <= 0 ? [caution("DAS")] : []),
    ...(avionics < AVIONICS_WEAK ? [caution("AVIONICS")] : []),
  ];

  return byUrgency(rows);
};

/** What of a view the panel goes by. */
export type WarnedJet = {
  you: Pick<
    View["you"],
    "airframe" | "damage" | "fuelKilograms" | "overspeeds"
  >;
};

/** What the panel shows by the last word of the server, and by the switches. */
export const cautionsAboard = ({ you }: WarnedJet): readonly Caution[] => {
  const broken = [
    ...(you.overspeeds.length > 0 ? [warn("OVERSPEED")] : []),
    ...cautionsOf(you.airframe, you.damage, you.fuelKilograms),
  ];
  const switched = switchCautions().filter(
    ({ word }) => !broken.some((row) => row.word === word),
  );

  if (switched.length === 0) return broken;

  const rows = [
    ...broken,
    ...switched.map(({ word, level }) =>
      level === "warning" ? warn(word) : caution(word),
    ),
  ];

  return byUrgency(rows);
};
