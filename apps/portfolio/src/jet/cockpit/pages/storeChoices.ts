import {
  carriedBy,
  fittingAt,
  type HardpointId,
  hardpointOf,
  type LoadId,
  loadOf,
  type Preset,
  presetOf,
  presets,
  type StoreKind,
  useLoadout,
} from "../../hardpoints";
import type { Box, Tile } from "../tile";
import { useCockpit } from "../useCockpit";
import { paintStores } from "./pictures/loads";
import { kindsOf } from "./storePlaces";

/** Beside the jet: whole loads, or what fits on the one place chosen. */
const ROOM: Box = { x: 350, y: 46, width: 350, height: 152 };
const GAP = 6;
/** Six places are enough but for a wing, which takes every rack. */
const FEW = { columns: 3, rows: 2 } as const;
const MANY = { columns: 4, rows: 3 } as const;
const FOOT = 18;

type Grid = { columns: number; rows: number };

const boxAt = (index: number, { columns, rows }: Grid): Box => {
  const width = (ROOM.width - GAP * (columns - 1)) / columns;
  const height = (ROOM.height - GAP * (rows - 1)) / rows;

  return {
    x: ROOM.x + (index % columns) * (width + GAP),
    y: ROOM.y + Math.floor(index / columns) * (height + GAP),
    width,
    height,
  };
};

const drawChoice =
  (kinds: readonly StoreKind[]): NonNullable<Tile["draw"]> =>
  (painter, { box, text, isOn }, isActive) => {
    const { x, y, width, height } = box;
    const isLit = isActive || isOn;
    const room = width * 0.92;
    const wide = painter.measure(text, { size: 13 });

    if (kinds.length > 0) {
      paintStores(
        painter,
        kinds,
        { x: x + 4, y: y + 4, width: width - 8, height: height - FOOT - 5 },
        isLit ? "bright" : "body",
      );
    }
    painter.text(
      text,
      x + width / 2,
      kinds.length > 0 ? y + height - FOOT / 2 - 2 : y + height / 2,
      {
        size: Math.min(13, (13 * room) / wide),
        align: "center",
        shade: "bright",
      },
    );
  };

type Choice = Pick<Tile, "id" | "spoken" | "text" | "isOn" | "activate"> & {
  kinds: readonly StoreKind[];
};

const choiceTile = (
  { kinds, ...tile }: Choice,
  index: number,
  grid: Grid,
): Tile => ({
  ...tile,
  box: boxAt(index, grid),
  value: null,
  look: "card",
  draw: drawChoice(kinds),
});

/** One of each kind that a whole load has. */
const kindsIn = ({ assignment }: Preset): readonly StoreKind[] => [
  ...new Set(carriedBy(assignment).map(({ load }) => load.kind)),
];

const presetTiles = (): readonly Tile[] =>
  presets.map((preset, index) => {
    const { assignment, load } = useLoadout.getState();
    const { id, name, note } = preset;
    const isOn = presetOf(assignment)?.id === id;

    return choiceTile(
      {
        id: `preset-${id}`,
        spoken: `Load ${name}: ${note}${isOn ? ", loaded" : ""}`,
        text: name,
        isOn,
        kinds: kindsIn(preset),
        activate: () => load(id),
      },
      index,
      FEW,
    );
  });

const nameOf = (load: LoadId): string => {
  const { name, count } = loadOf(load);
  const [first, ...rest] = name.replace(/ missiles?$/, "").split(" ");

  return count === 1
    ? name.replace(/ missile$/, "")
    : `${first} ${rest.join(" ")}`;
};

const optionTiles = (id: HardpointId): readonly Tile[] => {
  const { assignment, assign } = useLoadout.getState();
  const place = hardpointOf(id);
  const grid = place.place === "wing" ? MANY : FEW;
  const options = [null, ...fittingAt(id)].map((load, index) => {
    const isHung = (assignment[id] ?? null) === load;
    const name = load === null ? "Nothing" : loadOf(load).name;

    return choiceTile(
      {
        id: `store-${load ?? "none"}`,
        spoken: `${place.name}: ${name}${isHung ? ", hung" : ""}`,
        text: load === null ? name : nameOf(load),
        isOn: isHung,
        kinds: load === null ? [] : kindsOf(load),
        activate: () => assign(id, load),
      },
      index,
      grid,
    );
  });

  return [
    ...options,
    choiceTile(
      {
        id: "whole-loads",
        spoken: "Done with this place: whole loads",
        text: "Done",
        isOn: false,
        kinds: [],
        activate: () => useCockpit.setState({ hardpoint: null }),
      },
      options.length,
      grid,
    ),
  ];
};

/** What to hang next. */
export const choiceTiles = (): readonly Tile[] => {
  const { hardpoint } = useCockpit.getState();

  return hardpoint === null ? presetTiles() : optionTiles(hardpoint);
};
