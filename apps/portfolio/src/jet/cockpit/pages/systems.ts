import type { Painter } from "@/consoles";
import {
  engineReadings,
  MAXIMUM_THROTTLE,
  toCelsius,
  useEngines,
} from "../../engines";
import { FULL_FUEL_KILOGRAMS, inFuelKilograms } from "../../fuel";
import { onOrOff, readAuxiliary, readStatus } from "../../power";
import { isOnWheels, type Point } from "../../sensors";
import { flight, useJetSettings } from "../../settings";
import { toggleBay, toggleCanopy } from "../actions";
import type { Box, Page, Tile } from "../tile";
import { environmentLines } from "../environment/environmentLines";
import { putOutFire } from "../flyingSwitches";
import { type FlightCaution, flyingSeat, type FlyingSeat } from "../seat";
import { readSystemRows, stillEngines } from "../systemStates";
import { readTrim } from "../trim";
import { isOn, say, useCockpit } from "../useCockpit";
import { paintJetPlan } from "./pictures/paintJetPlan";
import { BODY_TOP, type Column, LABEL, paintGauge, paintLines } from "./lines";
import { paintSystems } from "./paintSystems";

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
        : "Gear: by its lever",
    ),
});

/** The dials are of engines that run: a fight says how much each still turns. */
const turningOf = (engine: "leftEngine" | "rightEngine"): number => {
  const seat = flyingSeat();

  if (!seat) return 1;
  if (seat.readCondition()[engine] === "lost") return 0;
  if (seat.readFuelKilograms() <= 0) return 0;

  const [left, right] = seat.readSystems().engines;

  return engine === "leftEngine" ? left : right;
};

/** How fast each fan turns, and how hot what the hotter sends out is. */
const engineGauge = (isShort: boolean) => {
  const { left, right, exhaustKelvins } = engineReadings;
  const turnings = [turningOf("leftEngine"), turningOf("rightEngine")] as const;
  const shares = [
    left.fanShare * turnings[0],
    right.fanShare * turnings[1],
  ] as const;
  const fans = shares.map((share) => Math.round(share * 100));
  const isOff =
    useEngines.getState().phase === "off" && Math.max(...turnings) <= 0.01;
  // What stands still cools down to the air that blows through it
  const heat = toCelsius(exhaustKelvins) * Math.max(...turnings);
  const celsius = Math.round(heat / 5) * 5;

  return {
    // Its value takes nearly the whole line, once both turn
    label: "ENG",
    value: isOff
      ? "OFF"
      : isShort
        ? `${fans.join("/")} %`
        : `${fans.join("/")} % ${celsius} °C`,
    share: isOff ? 0 : Math.max(...shares),
  };
};

/** Narrower than this, a gauge has no room for how hot it is. */
const WIDE_GAUGE = 170;

/** Fuel and engines, and what the lever asks of them. */
export const paintGauges = (
  painter: Painter,
  column: Column,
  top: number = BODY_TOP,
): void => {
  const throttle = Math.round(flight.values.throttle * 100);
  const lever = {
    label: "THROTTLE",
    value: `${throttle} %`,
    share: Math.min(flight.values.throttle / MAXIMUM_THROTTLE, 1),
  };

  const isShort = column.width < WIDE_GAUGE;

  paintGauge(painter, column, top + 6, fuelGauge());
  paintGauge(painter, column, top + 30, lever);
  paintGauge(painter, column, top + 54, engineGauge(isShort));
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
  // In the air it is small, and who flies knows what it is
  if (!isOnWheels()) return;

  painter.text("STICK AND PEDALS", middle.x, pedals + 15, {
    ...LABEL,
    size: 9,
    tracking: 0,
    align: "center",
  });
};

const GAUGES: Column = { x: 20, width: 186 };
const SWITCH_LINES: Column = { ...GAUGES, spacing: 14 };
/** Beside the small stick. */
const FLYING_LINES: Column = { ...SWITCH_LINES, width: 134 };
const ENVIRONMENT: Column = { x: 354, width: 182, spacing: 15.5 };
/** In the air the openings stay shut, and what is wrong takes their place. */
const CAUTIONS = { x: 588, y: BODY_TOP + 6, spacing: 15 } as const;
const OPENINGS = { x: 560, width: 140, height: 44 } as const;

const trimWords = (knob: "trim-roll" | "trim-yaw"): string =>
  readTrim(useCockpit.getState().knobs[knob] ?? 0.5);

const openingTiles = (): readonly Tile[] => [
  canopyTile({ ...OPENINGS, y: BODY_TOP }),
  bayTile({ ...OPENINGS, y: BODY_TOP + 50 }),
  gearTile({ ...OPENINGS, y: BODY_TOP + 100 }),
];

export const paintCautionRows = (
  painter: Painter,
  rows: readonly FlightCaution[],
  { x, y }: Point = CAUTIONS,
): void => {
  for (const [index, { word, level }] of rows.entries()) {
    painter.text(word, x, y + index * CAUTIONS.spacing, {
      size: 12,
      isMono: true,
      shade: level === "warning" ? "threat" : "bright",
    });
  }
};

/** In the air the jet itself takes the place of what is set on the ground. */
const PLAN = { x: 296, y: 121, length: 142 } as const;
const STICK: Box = { x: 234, y: BODY_TOP + 4, width: 92, height: 92 };
/** In the air it is beside the lines under the gauges. */
const SMALL_STICK: Box = { x: 164, y: BODY_TOP + 80, width: 42, height: 42 };
const SYSTEMS = { x: 376, y: BODY_TOP + 8, width: 200 } as const;
/** Over the rows from the third on. */
const FIRE: Box = { x: 376, y: BODY_TOP + 36, width: 200, height: 76 };
const ROWS_OVER_FIRE = 4;

export const isEngineBurning = (seat: FlyingSeat): boolean => {
  const { leftEngine, rightEngine } = seat.readCondition();

  return leftEngine === "burning" || rightEngine === "burning";
};

/** Over most of the systems, which can wait while an engine burns. */
export const fireTiles = (
  seat: FlyingSeat,
  box: Box = FIRE,
): readonly Tile[] =>
  isEngineBurning(seat)
    ? [
        {
          id: "engine-fire",
          spoken: "Engine fire: shut the engine down and put it out",
          box,
          text: "PUT OUT",
          value: "ENG FIRE",
          isOn: false,
          textSize: 22,
          look: "fire",
          activate: () => putOutFire(seat),
        },
      ]
    : [];

const LINES_TOP = BODY_TOP + 82;

const paintInAir = (painter: Painter, seat: FlyingSeat): void => {
  const rows = readSystemRows(seat);

  paintJetPlan(painter, seat.readCondition(), PLAN, stillEngines(seat));
  paintStick(painter, SMALL_STICK);
  paintSystems(
    painter,
    isEngineBurning(seat) ? rows.slice(0, ROWS_OVER_FIRE) : rows,
    SYSTEMS,
  );
  paintCautionRows(painter, seat.readCautions());
  paintLines(
    painter,
    FLYING_LINES,
    [
      ["Master", onOrOff(isOn("engine-master"))],
      ["Autopilot", onOrOff(isOn("autopilot"))],
      ["Roll trim", trimWords("trim-roll")],
      ["Yaw trim", trimWords("trim-yaw")],
    ],
    LINES_TOP,
  );
};

const paintOnGround = (painter: Painter): void => {
  paintStick(painter, STICK);
  painter.text("ENVIRONMENT", ENVIRONMENT.x, BODY_TOP + 6, {
    ...LABEL,
    shade: "body",
  });
  paintLines(painter, ENVIRONMENT, environmentLines(), BODY_TOP + 22);
  paintLines(
    painter,
    SWITCH_LINES,
    [
      ["APU", readAuxiliary(readStatus())],
      ["Engine master", onOrOff(isOn("engine-master"))],
      ["Roll trim", trimWords("trim-roll")],
      ["Yaw trim", trimWords("trim-yaw")],
      isOnWheels()
        ? ["Interlocks", "On wheels"]
        : ["Autopilot", onOrOff(isOn("autopilot"))],
    ],
    LINES_TOP,
  );
};

export const systemsPage: Page = {
  // The stick moves all the time in the air, and never by itself on the ground
  live: { milliseconds: 125, part: null, wholeEvery: 1 },
  tiles: () => {
    const seat = flyingSeat();

    if (seat) return fireTiles(seat);

    return isOnWheels() ? openingTiles() : [];
  },
  paint: (painter) => {
    paintGauges(painter, GAUGES);

    const seat = flyingSeat();

    if (seat) paintInAir(painter, seat);
    else paintOnGround(painter);
  },
};
