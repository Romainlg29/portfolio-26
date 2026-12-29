import type { Box } from "../../tile";
import { lightTiles } from "../lights";
import type { Pane } from "./pane";

const GAP = 6;
/** Of the height, what the lights have over the screens' brightness. */
const TOP_SHARE = 0.56;
const TOP_COUNT = 3;

const cardBox = (box: Box, index: number): Box => {
  const isTop = index < TOP_COUNT;
  const count = isTop ? TOP_COUNT : 2;
  const column = isTop ? index : index - TOP_COUNT;
  const width = (box.width - GAP * (count - 1)) / count;
  const top = (box.height - GAP) * TOP_SHARE;

  return {
    x: box.x + column * (width + GAP),
    y: isTop ? box.y : box.y + top + GAP,
    width,
    height: isTop ? top : box.height - GAP - top,
  };
};

export const lightsPane: Pane = {
  tiles: (box) => lightTiles((index) => cardBox(box, index)),
  // Its cards say all that there is
  paint: () => {},
};
