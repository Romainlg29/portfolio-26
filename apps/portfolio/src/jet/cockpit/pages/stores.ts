import type { Painter } from "@/consoles";
import {
  describeAt,
  type HardpointId,
  hardpointOf,
  loadOf,
  nextAt,
  summarize,
  useLoadout,
} from "../../hardpoints";
import type { Page, Tile } from "../tile";
import { isOn, useCockpit } from "../useCockpit";
import { type Column, paintLines } from "./lines";
import { choiceTiles } from "./storeChoices";
import { paintPlan, placeTiles } from "./storePlaces";

/** From above, nose up: a wing, the bay's three across, and the other wing. */
export const ROWS: readonly (readonly HardpointId[])[] = [
  ["left-wing-1", "bay-3", "bay-2", "bay-1", "right-wing-1"],
  ["left-wing-2", "bay-6", "bay-5", "bay-4", "right-wing-2"],
];

/** Beside the page's title. */
const HINT = { x: 222, y: 24.5, right: 700 } as const;

/** Narrower than this, a tile has no room for a hardpoint's name. */
const SMALL_TILE = 50;

type Grid = {
  x: number;
  y: number;
  width: number;
  height: number;
  gap: number;
};

const shortNameAt = (id: HardpointId): string => {
  const load = useLoadout.getState().assignment[id];

  return load === undefined ? "–" : loadOf(load).shortName;
};

/** The right wing's first is R1, and the bay's B1. */
const smallNameOf = (id: HardpointId): string =>
  `${id.at(0)!.toUpperCase()}${id.at(-1)}`;

const wideNameOf = (id: HardpointId): string =>
  hardpointOf(id).name.toUpperCase().replace("LEFT", "L").replace("RIGHT", "R");

/** One tile a hardpoint, for a press to do something to it. */
export const hardpointTiles = (
  { x, y, width, height, gap }: Grid,
  textSize: number,
  onPress: (id: HardpointId) => void,
  chosen: HardpointId | null = null,
): readonly Tile[] => {
  const isSmall = width < SMALL_TILE;

  return ROWS.flatMap((row, rowIndex) =>
    row.map((id, column) => {
      const { name } = hardpointOf(id);
      const { assignment } = useLoadout.getState();

      return {
        id,
        spoken: `${name}, ${describeAt(assignment, id)}`,
        box: {
          x: x + column * (width + gap),
          y: y + rowIndex * (height + gap),
          width,
          height,
        },
        text: isSmall ? smallNameOf(id) : wideNameOf(id),
        value: shortNameAt(id),
        isOn: chosen === null ? assignment[id] !== undefined : id === chosen,
        textSize,
        activate: () => onPress(id),
      };
    }),
  );
};

/** Hangs what comes next on a hardpoint: a press is enough, from the seat. */
export const cycle = (id: HardpointId): void => {
  const { assignment, assign } = useLoadout.getState();

  assign(id, nextAt(assignment, id));
};

/** What the jet weighs more for what it carries, and who sees it. */
export const paintLoad = (
  painter: Painter,
  column: Column,
  top: number,
): void => {
  const { assignment, arePylonsFitted } = useLoadout.getState();
  const { massKilograms, isStealth } = summarize(assignment, arePylonsFitted);

  paintLines(
    painter,
    column,
    [
      ["Load", `${massKilograms} kg`],
      ["Signature", isStealth ? "Stealth" : "Seen"],
      ["Master arm", isOn("master-arm") ? "Arm" : "Safe"],
    ],
    top,
  );
};

/** The jet with all that hangs on it, or what can hang on the place chosen. */
export const storesPage: Page = {
  tiles: () => {
    const { hardpoint } = useCockpit.getState();

    return hardpoint === null ? placeTiles() : choiceTiles(hardpoint);
  },
  paint: (painter) => {
    const { hardpoint } = useCockpit.getState();
    const { assignment, arePylonsFitted } = useLoadout.getState();
    const { massKilograms, isStealth } = summarize(assignment, arePylonsFitted);

    if (hardpoint === null) paintPlan(painter);
    painter.text(
      hardpoint === null
        ? "Press a place on the jet"
        : hardpointOf(hardpoint).name,
      HINT.x,
      HINT.y,
      { size: 12 },
    );
    painter.text(
      `${massKilograms} kg, ${isStealth ? "stealth" : "seen by radar"}`,
      HINT.right,
      HINT.y,
      { size: 12, shade: "bright", align: "right" },
    );
    painter.text("RELEASE INHIBITED", HINT.right, 211, {
      size: 10,
      align: "right",
    });
  },
};
