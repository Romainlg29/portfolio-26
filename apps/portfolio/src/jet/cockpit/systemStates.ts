import { type EngineSide, useEngines } from "../engines";
import { isAuxiliaryRunning, isGeneratorOnLine, usePower } from "../power";
import { isThrown } from "./jetSwitches";
import type { FlyingSeat, JetPart } from "./seat";
import { isOn } from "./useCockpit";

/** Out is switched on, and does not work: nothing drives it, or it is broken. */
export type SystemState = "on" | "off" | "out";

export type SystemRow = Readonly<{
  name: string;
  state: SystemState;
  /** Said in place of ON, OFF or OUT */
  word?: string;
  /** Whether it is off for most of a flight, and nothing to look at then */
  isSeldomOn?: boolean;
  /** The lights of the caution panel that say the same */
  cautions: readonly string[];
}>;

const ENGINES = {
  left: { number: 1, part: "leftEngine", letter: "L" },
  right: { number: 2, part: "rightEngine", letter: "R" },
} as const;

/** What is switched on works only with what it needs. */
const stateOf = (isSwitchedOn: boolean, isFed = true): SystemState => {
  if (!isSwitchedOn) return "off";

  return isFed ? "on" : "out";
};

const engineRow = (seat: FlyingSeat, side: EngineSide): SystemRow => {
  const { number, part, letter } = ENGINES[side];
  const phase = useEngines.getState().phases[side];
  const isShut =
    isThrown(side === "left" ? "leftEngineOff" : "rightEngineOff") ||
    isThrown("masterOff");
  const isWhole =
    seat.readCondition()[part] !== "lost" && seat.readFuelKilograms() > 0;
  const row = {
    name: `ENG ${number}`,
    cautions: [`${letter} ENG`, `${letter} ENG FIRE`],
  };

  if (phase === "starting" && isWhole && !isShut) {
    return { ...row, state: "out", word: "START" };
  }

  return { ...row, state: stateOf(!isShut, isWhole && phase === "running") };
};

const generatorRow = (side: EngineSide): SystemRow => {
  const { number, letter } = ENGINES[side];
  const isSwitchedOn = !isThrown(
    side === "left" ? "leftGeneratorOff" : "rightGeneratorOff",
  );

  return {
    name: `GEN ${number}`,
    state: stateOf(isSwitchedOn, isGeneratorOnLine(usePower.getState(), side)),
    cautions: [`${letter} GEN`],
  };
};

/** @param isMain Whether there is more current than the battery's */
const sensorRows = (
  seat: FlyingSeat,
  isMain: boolean,
): readonly SystemRow[] => {
  const mode = seat.readRadar();
  const isSwept = mode === "search" || mode === "track";
  const isJamming = isThrown("jams");

  return [
    {
      name: "RADAR",
      state: isSwept ? "on" : stateOf(mode === "broken" || !isMain, false),
      cautions: ["RADAR"],
    },
    {
      name: "JAMMER",
      state: stateOf(isJamming, isMain),
      isSeldomOn: true,
      cautions: isMain ? ["JAMMING"] : [],
    },
  ];
};

const cabinRows = (isMain: boolean): readonly SystemRow[] => [
  {
    name: "CABIN AIR",
    state: stateOf(!isThrown("cabinOpen"), isMain),
    cautions: ["CABIN"],
  },
  {
    name: "OXYGEN",
    state: stateOf(!isThrown("oxygenOff")),
    cautions: ["OXYGEN"],
  },
  {
    name: "SUIT FAN",
    state: stateOf(isOn("suit-vent")),
    cautions: ["SUIT HOT"],
  },
  { name: "DEFOG", state: stateOf(isOn("defog")), cautions: [] },
];

/** What a jet that flies has, two and two, and whether each of it works. */
export const readSystemRows = (seat: FlyingSeat): readonly SystemRow[] => {
  const power = usePower.getState();
  const isMain = power.isMainPowered;
  const isTurbineOn = isThrown("auxiliaryOn");
  const isTurbineUp = isAuxiliaryRunning(power);

  return [
    engineRow(seat, "left"),
    engineRow(seat, "right"),
    generatorRow("left"),
    generatorRow("right"),
    {
      name: "BATTERY",
      state: stateOf(!isThrown("batteryOff")),
      cautions: [],
    },
    {
      name: "APU",
      state: stateOf(isTurbineOn, isTurbineUp),
      ...(isTurbineOn && !isTurbineUp && { word: "START" }),
      isSeldomOn: true,
      cautions: [],
    },
    {
      name: "FUEL PUMP",
      state: stateOf(!isThrown("boostOff"), isMain),
      cautions: ["FUEL PUMP"],
    },
    {
      name: "IGNITION",
      state: stateOf(!isThrown("ignitionOff"), power.isPowered),
      cautions: ["IGNITION"],
    },
    {
      name: "ENG CTRL",
      state: stateOf(!isThrown("secondaryControl")),
      word: isThrown("secondaryControl") ? "SEC" : "PRI",
      cautions: ["ENG SEC"],
    },
    {
      name: "ANTI-ICE",
      state: stateOf(!isThrown("antiIceOff")),
      cautions: ["ANTI-ICE"],
    },
    ...sensorRows(seat, isMain),
    ...cabinRows(isMain),
  ];
};

/** Whether it is worth a look: what should work does not. */
export const isMissing = ({ state, isSeldomOn }: SystemRow): boolean =>
  state === "out" || (state === "off" && isSeldomOn !== true);

export const wordOf = ({ state, word }: SystemRow): string =>
  word ?? state.toUpperCase();

/** The engines that stand still, for a picture of the jet. */
export const stillEngines = (seat: FlyingSeat): readonly JetPart[] =>
  (["left", "right"] as const)
    .filter((side) => isMissing(engineRow(seat, side)))
    .map((side) => ENGINES[side].part);
