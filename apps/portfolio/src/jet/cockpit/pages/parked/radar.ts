import type { Painter } from "@/consoles";
import { INTERLOCKS } from "../../../sensors";
import type { Page } from "../../tile";
import { LABEL } from "../lines";
import { paintGoal, paintGrid, SCALE_Y, SCOPE } from "../radar";
import { paintScale, radarTile, scaleTiles } from "../sensorParts";
import { interlocksTile } from "./interlocks";
import { paintTest, testTile } from "./testLines";

const NOTICE = { width: 184, height: 74 } as const;
const COLUMN = { x: 458, width: 242, spacing: 16 } as const;
const FOOT = { y: 162, width: 117, height: 32, gap: 8 } as const;

/** Why there is nothing on the scope, where one would look for it. */
const paintNotice = (painter: Painter): void => {
  const { state, inhibits } = INTERLOCKS.radar;
  const middle = SCOPE.x + SCOPE.width / 2;
  const top = SCOPE.y + (SCOPE.height - NOTICE.height) / 2;
  const centered = { ...LABEL, align: "center" } as const;
  const box = { x: middle - NOTICE.width / 2, y: top, ...NOTICE };

  painter.fillBox(box, "screen");
  painter.outline(box, "dim");
  painter.text(state, middle, top + 20, {
    ...centered,
    size: 24,
    shade: "bright",
    tracking: 3,
  });
  painter.text("WEIGHT ON WHEELS", middle, top + 43, {
    ...centered,
    shade: "bright",
  });
  painter.text(inhibits, middle, top + 59, centered);
};

/** The radar in the hangar: on standby, with its scope still and empty. */
export const parkedRadarPage: Page = {
  tiles: () => [
    radarTile(),
    ...scaleTiles(SCALE_Y),
    testTile("radar", {
      x: COLUMN.x,
      y: FOOT.y,
      width: FOOT.width,
      height: FOOT.height,
    }),
    interlocksTile({
      x: COLUMN.x + FOOT.width + FOOT.gap,
      y: FOOT.y,
      width: FOOT.width,
      height: FOOT.height,
    }),
  ],
  paint: (painter) => {
    paintScale(painter, SCALE_Y);
    paintGrid(painter, SCOPE);
    paintNotice(painter);
    paintGoal(painter, SCOPE);
    paintTest(painter, "radar", COLUMN, 53);
    painter.stroke([COLUMN.x, 148, COLUMN.x + COLUMN.width, 148], "line");
  },
};
