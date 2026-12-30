import { useEngines } from "../engines";
import { isAuxiliaryRunning, usePower } from "../power";
import { isThrown, type JetSwitch } from "./jetSwitches";
import { flyingSeat, type FlightCaution } from "./seat";

/** So much ice in the inlets is felt. */
const ICED = 0.15;
/** Over this a pilot needs the oxygen that is off. */
const THIN_AIR_METERS = 4000;

const caution = (word: string): FlightCaution => ({ word, level: "caution" });
const warning = (word: string): FlightCaution => ({ word, level: "warning" });

/** What a switch by itself is worth a light for. */
const SWITCH_WORDS: readonly (readonly [JetSwitch, string])[] = [
  ["leftGeneratorOff", "L GEN"],
  ["rightGeneratorOff", "R GEN"],
  ["boostOff", "FUEL PUMP"],
  ["secondaryControl", "ENG SEC"],
  ["ignitionOff", "IGNITION"],
  ["antiIceOff", "ANTI-ICE"],
  ["cabinOpen", "CABIN"],
  ["suitOff", "SUIT HOT"],
  ["dumpsFuel", "FUEL DUMP"],
  ["gearDown", "GEAR"],
  ["jams", "JAMMING"],
];

/** What the switches of a jet that flies have left it without. */
export const switchCautions = (): readonly FlightCaution[] => {
  const seat = flyingSeat();

  if (!seat) return [];

  const { ice, gearWholeness, bayWholeness } = seat.readSystems();
  const power = usePower.getState();
  const { left, right } = useEngines.getState().phases;
  const hasEngine = left === "running" || right === "running";
  const isHigh = seat.readFlown().altitudeMeters > THIN_AIR_METERS;
  const rows = [
    !power.isMainPowered &&
      warning(power.isPowered ? "ON BATTERY" : "NO POWER"),
    !hasEngine && !isAuxiliaryRunning(power) && warning("HYD"),
    ice > ICED && warning("ENG ICE"),
    isThrown("oxygenOff") && (isHigh ? warning : caution)("OXYGEN"),
    gearWholeness <= 0 && caution("GEAR JAM"),
    bayWholeness <= 0 && caution("BAY DOOR"),
    left !== "running" && caution("L ENG"),
    right !== "running" && caution("R ENG"),
    ...SWITCH_WORDS.map(([name, word]) => isThrown(name) && caution(word)),
  ];

  return rows.filter((row) => row !== false);
};
