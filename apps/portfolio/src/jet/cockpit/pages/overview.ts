import type { Blueprint } from "../../blueprint";
import type { Page } from "../tile";
import { useCockpit } from "../useCockpit";
import { BODY_TOP, type Column, LABEL } from "./lines";
import { paintMap, rangeTiles } from "./map";
import { cycle, hardpointTiles, paintLoad } from "./stores";
import { bayTile, canopyTile, paintGauges } from "./systems";

const SYSTEMS: Column = { x: 20, width: 184 };
const STORES: Column = { x: 516, width: 184 };

/** All of the jet at once: its systems, what is round it, what it carries. */
export const overviewPage = (blueprint: Blueprint | null): Page => ({
  tiles: () => [
    canopyTile({ x: 20, y: BODY_TOP + 88, width: 89, height: 44 }),
    bayTile({ x: 115, y: BODY_TOP + 88, width: 89, height: 44 }),
    ...rangeTiles(
      { x: 222, y: BODY_TOP + 96, width: 38, height: 36 },
      { x: 460, y: BODY_TOP + 96, width: 38, height: 36 },
    ),
    ...hardpointTiles(
      { x: 505, y: BODY_TOP, width: 38, height: 40, gap: 1.5 },
      10,
      cycle,
    ),
  ],
  paint: (painter) => {
    const { mapRangeMeters } = useCockpit.getState();

    paintGauges(painter, SYSTEMS);
    paintMap(painter, blueprint, {
      x: 264,
      y: BODY_TOP - 4,
      width: 192,
      height: painter.height - BODY_TOP - 16,
    });
    painter.text(`${mapRangeMeters} M`, 222, BODY_TOP + 5, LABEL);
    paintLoad(painter, STORES, BODY_TOP + 98);
  },
});
