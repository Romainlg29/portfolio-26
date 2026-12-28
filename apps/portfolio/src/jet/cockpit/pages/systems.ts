import type { Painter } from "@/consoles";
import {
  engineReadings,
  MAXIMUM_THROTTLE,
  toCelsius,
  useEngines,
} from "../../engines";
import { FULL_FUEL_KILOGRAMS, inFuelKilograms } from "../../fuel";
import { onOrOff, readAuxiliary, readStatus } from "../../power";
import { isOnWheels } from "../../sensors";
import { flight, useJetSettings } from "../../settings";
import { toggleBay, toggleCanopy } from "../actions";
import type { Box, Page, Tile } from "../tile";
import { environmentLines } from "../environment/environmentLines";
import { flyingSeat } from "../seat";
import { readTrim } from "../trim";
import { isOn, say, useCockpit } from "../useCockpit";
import { BODY_TOP, type Column, LABEL, paintGauge, paintLines } from "./lines";

export const fuelGauge = () => {
  const seat = flyingSeat();
  const full = seat?.readFullFuelKilograms() ?? FULL_FUEL_KILOGRAMS;
  const kilograms = seat?.readFuelKilograms() ?? full;

  return {
    label: "FUEL",
    value: `${inFuelKilograms(kilograms)} KG`,
    share: Math.min(Math.max(kilograms / full, 0), 1),
  };
};

export const canopyTile = (box: Box): Tile => {
  const { isCanopyOpen } = useJetSettings.getState();
  const value = isCanopyOpen ? "OPEN" : "SHUT";

  return {
    id: "canopy",
    spoken: `Canopy, ${value.toLowerCase()}`,
    box,
    text: "CANOPY",
    value,
    isOn: isCanopyOpen,
    activate: toggleCanopy,
  };
};

export const bayTile = (box: Box): Tile => {
  const { isBayOpen } = useJetSettings.getState();
  const value = isBayOpen ? "OPEN" : "SHUT";

  return {
    id: "bay",
    spoken: `Weapon bay, ${value.toLowerCase()}`,
    box,
    text: "WPN BAY",
    value,
    isOn: isBayOpen,
    activate: toggleBay,
  };
};

const gearTile = (box: Box): Tile => ({
  id: "gear",
  spoken: isOnWheels()
    ? "Landing gear, down, weight on wheels"
    : "Landing gear, up",
  box,
  text: "GEAR",
  value: isOnWheels() ? "ON WHEELS" : "UP",
  isOn: isOnWheels(),
  activate: () =>
    say(
      isOnWheels()
        ? "Gear locked down: weight on wheels"
        : "Gear: up and locked in a fight",
    ),
});

/** How fast each fan turns, and how hot what the hotter sends out is. */
const engineGauge = () => {
  const { left, right, fanShare, exhaustKelvins } = engineReadings;
  const fans = [left, right].map((each) => Math.round(each.fanShare * 100));
  const isOff = useEngines.getState().phase === "off";
  const celsius = Math.round(toCelsius(exhaustKelvins) / 5) * 5;

  return {
    // Its value takes nearly the whole line, once both turn
    label: "ENG",
    value: isOff ? "OFF" : `${fans.join("/")} % ${celsius} °C`,
    share: isOff ? 0 : fanShare,
  };
};

/** Fuel and engines, and what the lever asks of them. */
export const paintGauges = (painter: Painter, column: Column): void => {
  const throttle = Math.round(flight.values.throttle * 100);
  const lever = {
    label: "THROTTLE",
    value: `${throttle} %`,
    share: Math.min(flight.values.throttle / MAXIMUM_THROTTLE, 1),
  };

  paintGauge(painter, column, BODY_TOP + 6, fuelGauge());
  paintGauge(painter, column, BODY_TOP + 30, lever);
  paintGauge(painter, column, BODY_TOP + 54, engineGauge());
};

/** Where the stick is in its travel, and the pedals under it. */
const paintStick = (painter: Painter, box: Box): void => {
  const { roll, pitch, yaw } = flight.values;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const reach = box.width / 2;
  const pedals = box.y + box.height + 14;
  const at = middle.x + yaw * reach;

  painter.outline(box, "dim");
  painter.stroke([middle.x, box.y, middle.x, box.y + box.height], "line");
  painter.stroke([box.x, middle.y, box.x + box.width, middle.y], "line");
  painter.ring(
    { x: middle.x + roll * reach, y: middle.y + pitch * reach },
    5,
    "bright",
  );
  painter.stroke([box.x, pedals, box.x + box.width, pedals], "line");
  painter.stroke([at, pedals - 5, at, pedals + 5], "bright", 3);
  painter.text("STICK AND PEDALS", middle.x, pedals + 15, {
    ...LABEL,
    size: 9,
    tracking: 0,
    align: "center",
  });
};

const GAUGES: Column = { x: 20, width: 186 };
const SWITCH_LINES: Column = { ...GAUGES, spacing: 14 };
const ENVIRONMENT: Column = { x: 354, width: 182, spacing: 15.5 };
/** In the air the openings stay shut, and what is wrong takes their place. */
const CAUTIONS = { x: 560, spacing: 15 } as const;
const OPENINGS = { x: 560, width: 140, height: 44 } as const;

const trimWords = (knob: "trim-roll" | "trim-yaw"): string =>
  readTrim(useCockpit.getState().knobs[knob] ?? 0.5);

const openingTiles = (): readonly Tile[] => [
  canopyTile({ ...OPENINGS, y: BODY_TOP }),
  bayTile({ ...OPENINGS, y: BODY_TOP + 50 }),
  gearTile({ ...OPENINGS, y: BODY_TOP + 100 }),
];

const paintCautions = (painter: Painter): void => {
  const cautions = flyingSeat()?.readCautions() ?? [];

  for (const [index, { word, level }] of cautions.entries()) {
    painter.text(word, CAUTIONS.x, BODY_TOP + 6 + index * CAUTIONS.spacing, {
      size: 12,
      isMono: true,
      shade: level === "warning" ? "threat" : "bright",
    });
  }
};

export const systemsPage: Page = {
  // The stick moves all the time in the air, and never by itself on the ground
  live: { milliseconds: 125, part: null, wholeEvery: 1 },
  tiles: () => (isOnWheels() ? openingTiles() : []),
  paint: (painter) => {
    paintGauges(painter, GAUGES);
    paintLines(
      painter,
      SWITCH_LINES,
      [
        ["APU", readAuxiliary(readStatus())],
        ["Engine master", onOrOff(isOn("engine-master"))],
        ["Roll trim", trimWords("trim-roll")],
        ["Yaw trim", trimWords("trim-yaw")],
        ["Interlocks", isOnWheels() ? "On wheels" : "Free"],
      ],
      BODY_TOP + 82,
    );
    paintStick(painter, { x: 234, y: BODY_TOP + 4, width: 92, height: 92 });
    painter.text("ENVIRONMENT", ENVIRONMENT.x, BODY_TOP + 6, {
      ...LABEL,
      shade: "body",
    });
    paintLines(painter, ENVIRONMENT, environmentLines(), BODY_TOP + 22);
    paintCautions(painter);
  },
};
