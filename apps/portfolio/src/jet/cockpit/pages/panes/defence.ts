import { readIncoming } from "../../readTracks";
import type { Box } from "../../tile";
import {
  emitterLines,
  measureTiles,
  paintReceiver,
  paintWarningBox,
} from "../defence";
import { paintLines } from "../lines";
import type { Rose } from "../rose";
import { isWide, type Pane } from "./pane";

const GAP = 6;
const WARNING_HEIGHT = 46;
const KEY_HEIGHT = 34;
const LINE_SPACING = 14;
const FIRST_LINE = 9;
/** Those there is room for under the keys. */
const LINE_COUNT = 3;

const roseIn = ({ x, y, height }: Box): Rose => {
  const radius = height / 2 - 1;

  return { center: { x: x + height / 2, y: y + height / 2 }, radius };
};

/** Beside the rose, which is as wide as it is high. */
const besideRose = ({ x, y, width, height }: Box): Box => ({
  x: x + height + GAP,
  y,
  width: width - height - GAP,
  height,
});

const keyTop = ({ y }: Box): number => y + WARNING_HEIGHT + GAP;

/** Chaff and flares, side by side or under each other. */
const keyBox = (box: Box, index: number): Box => {
  const { x, width, y, height } = besideRose(box);
  const top = keyTop(box);

  if (isWide(box)) {
    const half = (width - GAP) / 2;

    return {
      x: x + index * (half + GAP),
      y: top,
      width: half,
      height: KEY_HEIGHT,
    };
  }

  const tall = (y + height - top - GAP) / 2;

  return { x, y: top + index * (tall + GAP), width, height: tall };
};

/** What the warning receiver has, and what there is against it. */
export const defencePane: Pane = {
  tiles: (box) => measureTiles((index) => keyBox(box, index)),
  paint: (painter, box) => {
    const warning = readIncoming();
    const beside = besideRose(box);

    paintReceiver(painter, warning, roseIn(box));
    paintWarningBox(
      painter,
      warning,
      { ...beside, height: WARNING_HEIGHT },
      isWide(box) ? "MISSILE APPROACH" : "MISSILE",
    );
    if (!isWide(box)) return;

    paintLines(
      painter,
      { ...beside, spacing: LINE_SPACING },
      emitterLines().slice(0, LINE_COUNT),
      keyTop(box) + KEY_HEIGHT + FIRST_LINE,
    );
  },
};
