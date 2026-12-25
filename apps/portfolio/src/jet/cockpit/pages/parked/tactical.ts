import type { Painter } from "@/consoles";
import { type Blueprint, paintBlueprint } from "../../../blueprint";
import {
  type Area,
  INTERLOCKS,
  onPlan,
  type Point,
  type Steerpoint,
  useSensors,
} from "../../../sensors";
import type { Page, Tile } from "../../tile";
import { say, useCockpit } from "../../useCockpit";
import { type Column, LABEL, paintLines } from "../lines";
import { paintMap, rangeTiles } from "../map";
import {
  inKilometers,
  inThreeFigures,
  paintScale,
  radarTile,
  scaleTiles,
} from "../sensorParts";
import { paintSteerpoint } from "../symbols";
import { interlocksTile } from "./interlocks";

const PLAN: Area = { x: 100, y: 46, width: 206, height: 148 };
const JET: Point = { x: PLAN.x + PLAN.width / 2, y: PLAN.y + PLAN.height / 2 };
/** Where the scale ends: room is left round it for the compass. */
const REACH = 58;
const HANGAR: Area = { x: 316, y: 46, width: 190, height: 148 };
const COLUMN: Column = { x: 524, width: 176, spacing: 15 };
const SCALE_Y = 92;
const JET_LENGTH = 18;
const FOOT = { y: 168, width: 84, height: 26 } as const;

const TICK_DEGREES = 10;
const LETTERS = new Map([
  [0, "N"],
  [90, "E"],
  [180, "S"],
  [270, "W"],
]);
const FARTHEST_METERS = 200_000;
const FULL_CIRCLE = 360;

const at = (bearingDegrees: number, reach: number): Point =>
  onPlan({ bearingDegrees, rangeMeters: reach }, JET, 1);

/** The compass, with the scale inside it and the jet in the middle. */
const paintCompass = (painter: Painter, blueprint: Blueprint | null): void => {
  const { scaleMeters } = useSensors.getState();

  painter.ring(JET, REACH, "dim");
  painter.ring(JET, REACH / 2, "line");
  for (let bearing = 0; bearing < FULL_CIRCLE; bearing += TICK_DEGREES) {
    const from = at(bearing, REACH);
    const to = at(bearing, REACH + (bearing % 30 === 0 ? 5 : 3));
    const letter = LETTERS.get(bearing);

    painter.stroke([from.x, from.y, to.x, to.y], "dim");
    if (letter === undefined) continue;

    const { x, y } = at(bearing, REACH + 11);

    painter.text(letter, x, y, {
      ...LABEL,
      size: 10,
      tracking: 0,
      align: "center",
      shade: bearing === 0 ? "bright" : "dim",
    });
  }
  painter.text(
    inKilometers(scaleMeters / 2),
    JET.x - REACH / 2 + 4,
    JET.y + 6,
    { ...LABEL, size: 9, tracking: 0 },
  );
  if (blueprint) paintBlueprint(painter, blueprint, JET, JET_LENGTH);
};

/** The way to the steerpoint, as far as the scale goes. */
const paintRoute = (painter: Painter): void => {
  const { steerpoint, scaleMeters } = useSensors.getState();

  if (!steerpoint) return;

  const share = steerpoint.rangeMeters / scaleMeters;
  const from = at(steerpoint.bearingDegrees, JET_LENGTH / 2 + 3);
  const to = at(steerpoint.bearingDegrees, Math.min(share, 1) * REACH);

  painter.context.setLineDash([3, 3]);
  painter.stroke([from.x, from.y, to.x, to.y], "body");
  painter.context.setLineDash([]);
  if (share <= 1) paintSteerpoint(painter, to);
};

/** Puts the steerpoint where the plan is pressed. */
const steerTo = ({ x, y }: Point): void => {
  const across = x - JET.x;
  const up = JET.y - y;
  const degrees = Math.round((Math.atan2(across, up) * 180) / Math.PI);
  const kilometers = Math.round(
    (Math.hypot(across, up) / REACH) *
      (useSensors.getState().scaleMeters / 1000),
  );
  const steerpoint: Steerpoint = {
    bearingDegrees: (degrees + FULL_CIRCLE) % FULL_CIRCLE,
    rangeMeters: Math.min(kilometers * 1000, FARTHEST_METERS),
  };

  if (kilometers === 0) return;

  useSensors.setState({ steerpoint });
  say(`Steerpoint set: ${steerpointWords(steerpoint)}`);
};

const steerpointWords = ({ bearingDegrees, rangeMeters }: Steerpoint): string =>
  `${inThreeFigures(bearingDegrees)}° ${inKilometers(rangeMeters)} km`;

const paintState = (painter: Painter): void => {
  const { steerpoint } = useSensors.getState();

  painter.text("OWN JET", COLUMN.x, 53, { ...LABEL, shade: "body" });
  paintLines(
    painter,
    COLUMN,
    [
      ["Nose", "000°"],
      ["Wheels", "On ground"],
      ["Stpt", steerpoint ? steerpointWords(steerpoint) : "Not set"],
    ],
    69,
  );
  painter.stroke([COLUMN.x, 109, COLUMN.x + COLUMN.width, 109], "line");
  paintLines(
    painter,
    COLUMN,
    [
      ["Infrared", "On, passive"],
      ["RWR", INTERLOCKS.warning.state],
      ["Jammer", INTERLOCKS.jammer.state],
    ],
    122,
  );
};

const clearTile = (): Tile => {
  const { steerpoint } = useSensors.getState();

  return {
    id: "steerpoint-clear",
    spoken: steerpoint
      ? `Clear the steerpoint, ${steerpointWords(steerpoint)}`
      : "No steerpoint: enter one on the keypad",
    box: { x: COLUMN.x + COLUMN.width - FOOT.width, ...FOOT },
    text: "CLR STPT",
    value: null,
    isOn: steerpoint !== null,
    textSize: 11,
    activate: () => {
      useSensors.setState({ steerpoint: null });
      say(steerpoint ? "Steerpoint cleared" : "Steerpoint: none set");
    },
  };
};

/** Where the jet stands and where it might go: there is no one round it. */
export const parkedTacticalPage = (blueprint: Blueprint | null): Page => ({
  tiles: () => [
    radarTile(),
    ...scaleTiles(SCALE_Y),
    ...rangeTiles(
      { x: HANGAR.x + 4, y: 166, width: 26, height: 24 },
      { x: HANGAR.x + HANGAR.width - 30, y: 166, width: 26, height: 24 },
    ),
    interlocksTile({ x: COLUMN.x, ...FOOT }),
    clearTile(),
  ],
  paint: (painter) => {
    const { mapRangeMeters } = useCockpit.getState();

    paintScale(painter, SCALE_Y);
    paintCompass(painter, blueprint);
    paintRoute(painter);
    painter.outline(PLAN, painter.isActive("plan") ? "dim" : "line");
    painter.press("plan", PLAN, (press) => {
      if (press) steerTo(press);
    });
    paintMap(painter, blueprint, HANGAR);
    painter.outline(HANGAR, "line");
    for (const [line, words] of ["HANGAR", `${mapRangeMeters} M`].entries()) {
      painter.text(words, HANGAR.x + 6, HANGAR.y + 10 + line * 12, {
        ...LABEL,
        size: 9,
        tracking: 0,
        shade: "body",
      });
    }
    paintState(painter);
  },
});
