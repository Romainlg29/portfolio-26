import { inFuelKilograms } from "../../fuel";
import { press } from "../actions";
import { HELMET_VIEWS, toggleHelmetView } from "../flyingActions";
import type { FlyingSeat, HelmetSetting } from "../seat";
import type { Box, Tile } from "../tile";
import { showPage } from "../useCockpit";

const ROW = { y: 8, height: 30 } as const;
const FUEL: Box = { ...ROW, x: 20, width: 74 };
const LIMITER: Box = { ...ROW, x: 98, width: 62 };
/** Where the tabs may start, beside it. */
export const TABS_X = 166;

const openSystems = (): void => showPage("systems");

/** The fuel left, or what is more urgent still: how long is left to turn back. */
const fuelTile = (seat: FlyingSeat): Tile => {
  const seconds = seat.readSecondsToTurnBack();
  const fuel = inFuelKilograms(seat.readFuelKilograms());
  const isLow = seat.readCautions().some(({ word }) => word === "FUEL LOW");
  const isOutside = seconds !== null;

  return {
    id: "fuel-state",
    spoken: isOutside
      ? `Turn back, ${seconds} seconds left`
      : `Fuel, ${fuel} kilograms${isLow ? ", low" : ""}`,
    box: FUEL,
    text: isOutside ? "TURN BACK" : "FUEL KG",
    value: isOutside ? `${seconds} S` : fuel,
    isOn: false,
    look: isOutside || isLow ? "alarm" : "plain",
    activate: openSystems,
  };
};

/** Whether the flight computer keeps the wings from a stall. */
const limiterTile = (seat: FlyingSeat): Tile => {
  const isOff = seat.readIsLimiterOff();

  return {
    id: "limiter-state",
    spoken: `Angle limiter, ${isOff ? "off" : "on"}`,
    box: LIMITER,
    text: "LIMITER",
    value: isOff ? "OFF" : "ON",
    isOn: false,
    look: isOff ? "alarm" : "plain",
    activate: () => press("flight-controls"),
  };
};

/** At the foot of every page, at the right: the helmet's views. */
const HELMET_KEYS: readonly { setting: HelmetSetting; name: string }[] = [
  { setting: "seeThrough", name: "DAS" },
  { setting: "nightView", name: "NIGHT" },
  { setting: "thermalView", name: "THERMAL" },
  { setting: "helmetMarks", name: "MARKS" },
];
const HELMET_BOX = { x: 502, y: 202, width: 48, height: 18, gap: 4 } as const;

const helmetTiles = (seat: FlyingSeat): readonly Tile[] => {
  const views = seat.readHelmet();
  const { x, y, width, height, gap } = HELMET_BOX;

  return HELMET_KEYS.map(({ setting, name }, index) => ({
    id: `helmet-${setting}`,
    spoken: `${HELMET_VIEWS[setting]}, ${views[setting] ? "on" : "off"}`,
    box: { x: x + index * (width + gap), y, width, height },
    text: name,
    value: null,
    isOn: views[setting],
    textSize: 10,
    activate: () => toggleHelmetView(setting),
  }));
};

/** What must be in reach on every page of a jet that flies. */
export const flightStateTiles = (seat: FlyingSeat): readonly Tile[] => [
  fuelTile(seat),
  limiterTile(seat),
  ...helmetTiles(seat),
];
