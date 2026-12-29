import type { Painter } from "@/consoles";
import {
  INTERLOCKS,
  type InterlockName,
  type MeasureName,
  useMeasures,
  whyInhibited,
} from "../../../sensors";
import { pointOut } from "../../pointOut";
import type { Page, Tile } from "../../tile";
import { say } from "../../useCockpit";
import { paintRose } from "../defence";
import { SCOPE } from "../rose";
import { LABEL } from "../lines";
import { interlockTiles, paintInterlocks } from "./interlocks";
import { paintTest, testTile } from "./testLines";

const ROSE = { x: 100, y: 120 } as const;
const TABLE = { x: 200, y: 46, width: 292 } as const;
const COLUMN = { x: 520, width: 180, spacing: 13 } as const;

const MEASURES: readonly {
  id: MeasureName | "jammer";
  name: string;
  interlock: InterlockName;
}[] = [
  { id: "chaff", name: "Chaff", interlock: "measures" },
  { id: "flares", name: "Flares", interlock: "measures" },
  { id: "jammer", name: "Jammer", interlock: "jammer" },
];

const readAboard = (id: MeasureName | "jammer"): string =>
  id === "jammer" ? "" : `, ${useMeasures.getState()[id]} aboard`;

const measureTiles = (): readonly Tile[] =>
  MEASURES.map(({ id, name, interlock }, index) => {
    const { state, spokenState } = INTERLOCKS[interlock];

    return {
      id,
      spoken: `${name}, ${spokenState}${readAboard(id)}: weight on wheels`,
      box: { x: COLUMN.x + index * 62, y: 46, width: 56, height: 34 },
      text: name.toUpperCase(),
      value: state,
      isOn: false,
      activate: () => {
        say(whyInhibited(interlock, name) ?? name);
        pointOut(id);
      },
    };
  });

/** The receiver's rose, dark: nobody is listened for. */
const paintReceiver = (painter: Painter): void => {
  const { x, y } = ROSE;
  const { code, state } = INTERLOCKS.warning;
  const centered = { ...LABEL, align: "center" } as const;

  paintRose(painter, { ...SCOPE, center: ROSE });
  painter.fillBox({ x: x - 34, y: y - 22, width: 68, height: 44 }, "screen");
  painter.text(state, x, y - 6, {
    ...centered,
    size: 22,
    shade: "bright",
    tracking: 3,
  });
  painter.text("ON GROUND", x, y + 13, { ...centered, size: 9, tracking: 0 });
  painter.text(code, 20, 53, { ...LABEL, size: 12, shade: "body" });
};

/** What would defend the jet, all of it held, and what holds it. */
export const parkedDefencePage: Page = {
  tiles: () => [
    ...interlockTiles(TABLE),
    ...measureTiles(),
    testTile("defence", { x: COLUMN.x, y: 168, width: 180, height: 26 }),
  ],
  paint: (painter) => {
    const { chaff, flares } = useMeasures.getState();

    paintReceiver(painter);
    paintInterlocks(painter, TABLE);
    painter.text(`${chaff}`, COLUMN.x + 28, 88, {
      ...LABEL,
      size: 10,
      align: "center",
    });
    painter.text(`${flares}`, COLUMN.x + 90, 88, {
      ...LABEL,
      size: 10,
      align: "center",
    });
    paintTest(painter, "defence", COLUMN, 103);
  },
};
