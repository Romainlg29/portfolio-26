import { type FlightCaution, flyingSeat, type FlyingSeat } from "../../seat";
import { isMissing, readSystemRows, stillEngines } from "../../systemStates";
import type { Box } from "../../tile";
import type { Column } from "../lines";
import { paintJetPlan } from "../pictures/paintJetPlan";
import {
  fireTiles,
  isEngineBurning,
  paintCautionRows,
  paintGauges,
} from "../systems";
import { isWide, type Pane } from "./pane";

const GAUGE_SHARE = 0.56;
/** Under the three gauges. */
const FOOT_TOP = 76;
const ROW_COUNT = 4;
/** How wide the jet is, of its length, with some room round it. */
const JET_WIDTH_SHARE = 0.9;

const columnOf = ({ x, width }: Box): Column => ({
  x,
  width: width * GAUGE_SHARE,
});

const footOf = (box: Box): Box => ({
  ...columnOf(box),
  y: box.y + FOOT_TOP,
  height: box.height - FOOT_TOP,
});

/** What is wrong, then what else is off: there is no room for what works. */
const readRows = (seat: FlyingSeat): readonly FlightCaution[] => {
  const cautions = seat.readCautions();
  const words = new Set(cautions.map(({ word }) => word));
  const missing = readSystemRows(seat).filter(
    (row) => isMissing(row) && !row.cautions.some((word) => words.has(word)),
  );

  return [
    ...cautions,
    ...missing.map(({ name, state }): FlightCaution => ({
      word: `${name} ${state.toUpperCase()}`,
      level: "caution",
    })),
  ];
};

/** The last line says how many more there are than fit. */
const cutTo = (
  rows: readonly FlightCaution[],
  count: number,
): readonly FlightCaution[] =>
  rows.length <= count
    ? rows
    : [
        ...rows.slice(0, count - 1),
        { word: `+${rows.length - count + 1} MORE`, level: "caution" },
      ];

/** Fuel and engines, what is wrong or off, and how each part of the jet is. */
export const systemsPane: Pane = {
  tiles: (box) => {
    const seat = flyingSeat();

    return seat ? fireTiles(seat, footOf(box)) : [];
  },
  paint: (painter, box) => {
    const seat = flyingSeat();
    const { x, y } = footOf(box);

    paintGauges(painter, columnOf(box), box.y);
    if (!seat) return;

    const plan = {
      x: box.x + box.width * (GAUGE_SHARE + 1) * 0.5,
      y: box.y + box.height / 2,
      length: Math.min(
        box.height * 0.94,
        (box.width * (1 - GAUGE_SHARE)) / JET_WIDTH_SHARE,
      ),
    };

    paintJetPlan(painter, seat.readCondition(), plan, stillEngines(seat));
    // The key against a fire is there in their place
    if (isEngineBurning(seat)) return;

    const columnCount = isWide(box) ? 2 : 1;
    const rows = cutTo(readRows(seat), ROW_COUNT * columnCount);

    for (let column = 0; column < columnCount; column += 1) {
      paintCautionRows(
        painter,
        rows.slice(column * ROW_COUNT, (column + 1) * ROW_COUNT),
        { x: x + (column * columnOf(box).width) / columnCount, y: y + 6 },
      );
    }
  },
};
