import { flyingSeat } from "../../seat";
import type { Box } from "../../tile";
import type { Column } from "../lines";
import { paintJetPlan } from "../pictures/paintJetPlan";
import {
  fireTiles,
  isEngineBurning,
  paintCautions,
  paintGauges,
} from "../systems";
import type { Pane } from "./pane";

const GAUGE_SHARE = 0.56;
/** Under the three gauges. */
const FOOT_TOP = 76;
const CAUTION_COUNT = 4;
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

/** Fuel and engines, what is wrong, and how each part of the jet is. */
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

    paintJetPlan(painter, seat.readCondition(), {
      x: box.x + box.width * (GAUGE_SHARE + 1) * 0.5,
      y: box.y + box.height / 2,
      length: Math.min(
        box.height * 0.94,
        (box.width * (1 - GAUGE_SHARE)) / JET_WIDTH_SHARE,
      ),
    });
    // The key against a fire is there in their place
    if (!isEngineBurning(seat)) {
      paintCautions(painter, { x, y: y + 6 }, CAUTION_COUNT);
    }
  },
};
