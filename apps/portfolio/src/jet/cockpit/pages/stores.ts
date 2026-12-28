import type { Painter } from "@/consoles";
import {
  describeAt,
  fittingAt,
  type HardpointId,
  hardpointOf,
  type LoadId,
  loadOf,
  nextAt,
  presetOf,
  presets,
  summarize,
  useLoadout,
} from "../../hardpoints";
import type { Box, Page, Tile } from "../tile";
import { isOn, useCockpit } from "../useCockpit";
import { launchPart, paintLaunch, weaponTile } from "./launch";
import { BODY_TOP, type Column, LABEL, paintLines } from "./lines";
import { masterArmTile } from "./masterArm";

/** From above, nose up: a wing, the bay's three across, and the other wing. */
export const ROWS: readonly (readonly HardpointId[])[] = [
  ["left-wing-1", "bay-3", "bay-2", "bay-1", "right-wing-1"],
  ["left-wing-2", "bay-6", "bay-5", "bay-4", "right-wing-2"],
];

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

const OPTIONS_X = 362;
const OPTIONS_WIDTH = 205;
const OPTIONS_RIGHT = OPTIONS_X + OPTIONS_WIDTH;
const OPTION_GAP = 5;
/** The bay's few, by their names. */
const FEW = { columns: 2, height: 34 } as const;
/** A wing's many, a kind and its racks in a row where they fill one. */
const MANY = { columns: 3, height: 30 } as const;

const optionTile = (
  id: HardpointId,
  load: LoadId | null,
  index: number,
): Tile => {
  const { assignment, assign } = useLoadout.getState();
  const isHung = (assignment[id] ?? null) === load;
  const isWing = hardpointOf(id).place === "wing";
  const { columns, height } = isWing ? MANY : FEW;
  const width = (OPTIONS_WIDTH - OPTION_GAP * (columns - 1)) / columns;
  const name = load === null ? "Nothing" : loadOf(load).name;
  const shortName = load === null ? "NONE" : loadOf(load).shortName;
  const box: Box = {
    x: OPTIONS_X + (index % columns) * (width + OPTION_GAP),
    y: BODY_TOP + 16 + Math.floor(index / columns) * (height + OPTION_GAP),
    width,
    height,
  };

  return {
    id: `store-${load ?? "none"}`,
    spoken: `${hardpointOf(id).name}: ${name}${isHung ? ", hung" : ""}`,
    box,
    text: isWing ? shortName : name.toUpperCase().replace(" MISSILE", ""),
    value: null,
    isOn: isHung,
    textSize: 11,
    activate: () => assign(id, load),
  };
};

const presetTiles = (): readonly Tile[] =>
  presets.map(({ id, name }, index) => {
    const { assignment, load } = useLoadout.getState();

    return {
      id: `preset-${id}`,
      spoken: `Load ${name}`,
      box: { x: 20 + index * 67, y: BODY_TOP + 112, width: 62, height: 34 },
      text: name.toUpperCase(),
      value: null,
      isOn: presetOf(assignment)?.id === id,
      textSize: 11,
      activate: () => load(id),
    };
  });

const ARM: Box = { x: 582, y: BODY_TOP, width: 118, height: 54 };

/** Every hardpoint, what fits on the one chosen, and what may leave it. */
export const storesPage: Page = {
  // The target it could be launched at moves
  live: { milliseconds: 500, part: launchPart, wholeEvery: 4 },
  tiles: () => {
    const { hardpoint } = useCockpit.getState();

    return [
      ...hardpointTiles(
        { x: 20, y: BODY_TOP, width: 62, height: 50, gap: 5 },
        13,
        (id) => useCockpit.setState({ hardpoint: id }),
        hardpoint,
      ),
      ...[null, ...fittingAt(hardpoint)].map((load, index) =>
        optionTile(hardpoint, load, index),
      ),
      ...presetTiles(),
      masterArmTile(ARM),
      weaponTile(),
    ];
  },
  paint: (painter) => {
    const { hardpoint } = useCockpit.getState();
    const { assignment, arePylonsFitted } = useLoadout.getState();
    const { massKilograms, isStealth } = summarize(assignment, arePylonsFitted);

    painter.text(
      hardpointOf(hardpoint).name.toUpperCase(),
      OPTIONS_X,
      BODY_TOP + 5,
      { ...LABEL, shade: "bright" },
    );
    painter.text(
      `${massKilograms} KG  ${isStealth ? "STEALTH" : "SEEN"}`,
      OPTIONS_RIGHT,
      BODY_TOP + 5,
      { ...LABEL, size: 10, tracking: 0, align: "right" },
    );
    paintLaunch(painter);
  },
};
