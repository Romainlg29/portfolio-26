import type { ShapeName } from "@/shell/shapes";
import {
  GLASS_INK,
  type GlassBox,
  type GlassLook,
  glassFont,
  paintGlass,
  paintShape,
} from "./glass";
import type { Layout, Part } from "./GlassBoard";

/** In millimetres, a metre away: as large as a finger wants it. */
export const KEY = { size: 52, gap: 8 } as const;
const PADDING = 12;
/** Between two groups of keys. */
const GROUP_GAP = 34;
const ICON = 22;
const WORDS = { size: 18, padding: 20, gap: 9, most: 190 } as const;
const MARK_RADIUS = 5;
const LABEL = { size: 14, value: 18, width: 72, apart: 10 } as const;

/** One key: an icon, a word, or both. */
export type GlassKey = {
  id: string;
  /** What it does, in words */
  name: string;
  icon?: ShapeName;
  words?: string;
  /** A dot before its words */
  mark?: string;
  isMain?: boolean;
  /** What it turns on is on */
  isOn?: boolean;
  size?: number;
  press: () => void;
};

/** What stands between two keys: what they turn up and down, and how far it is. */
export type GlassLabel = { label: string; value?: string };

export type GlassGroup = readonly (GlassKey | GlassLabel)[];

type Placed = { x: number; width: number; entry: GlassKey | GlassLabel };

const isLabel = (entry: GlassKey | GlassLabel): entry is GlassLabel =>
  "label" in entry;

const widthOf = (
  context: CanvasRenderingContext2D,
  entry: GlassKey | GlassLabel,
): number => {
  if (isLabel(entry)) {
    context.font = glassFont(LABEL.value, 590);

    return Math.max(
      LABEL.width,
      Math.min(context.measureText(entry.label).width + 20, WORDS.most),
    );
  }

  const { words, icon, mark, size = KEY.size } = entry;

  if (words === undefined) return size;

  context.font = glassFont(WORDS.size);

  return (
    Math.min(context.measureText(words).width, WORDS.most) +
    WORDS.padding * 2 +
    (icon ? ICON + WORDS.gap : 0) +
    (mark === undefined ? 0 : MARK_RADIUS * 2 + WORDS.gap)
  );
};

/** One with a coloured dot stays dark, or that would not be seen on it. */
const isWhite = ({ isMain, isOn, mark }: GlassKey): boolean =>
  isMain === true || (isOn === true && mark === undefined);

const lookOf = (key: GlassKey, isLit: boolean): GlassLook => {
  if (isWhite(key)) return isLit ? "mainLit" : "main";

  return isLit || key.isOn === true ? "lit" : "key";
};

/** Paints a key: its glass, and in the middle of it what it says. */
export const paintKey = (
  context: CanvasRenderingContext2D,
  key: GlassKey,
  box: GlassBox,
  isLit: boolean,
): void => {
  const { icon, words, mark, size = KEY.size } = key;
  const y = box.y + box.height / 2;

  paintGlass(context, box, box.height, lookOf(key, isLit));
  context.fillStyle = isWhite(key) ? GLASS_INK.dark : GLASS_INK.bright;
  if (words === undefined) {
    if (icon) {
      paintShape(context, icon, {
        x: box.x + box.width / 2,
        y,
        size: (ICON * size) / KEY.size,
      });
    }

    return;
  }

  let x = box.x + WORDS.padding;

  if (icon) {
    paintShape(context, icon, { x: x + ICON / 2, y, size: ICON });
    x += ICON + WORDS.gap;
  }
  if (mark !== undefined) {
    context.save();
    context.fillStyle = mark;
    context.beginPath();
    context.arc(x + MARK_RADIUS, y, MARK_RADIUS, 0, Math.PI * 2);
    context.fill();
    context.restore();
    x += MARK_RADIUS * 2 + WORDS.gap;
  }
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = glassFont(WORDS.size);
  context.fillText(words, x, y + 1, WORDS.most);
};

const paintLabel = (
  context: CanvasRenderingContext2D,
  { label, value }: GlassLabel,
  x: number,
  y: number,
): void => {
  context.textAlign = "center";
  context.textBaseline = "middle";
  if (value === undefined) {
    context.fillStyle = GLASS_INK.bright;
    context.font = glassFont(LABEL.value, 590);
    context.fillText(label, x, y + 1, WORDS.most);

    return;
  }

  context.fillStyle = GLASS_INK.dim;
  context.font = glassFont(LABEL.size);
  context.fillText(label, x, y - LABEL.apart);
  context.fillStyle = GLASS_INK.bright;
  context.font = glassFont(LABEL.value, 590);
  context.fillText(value, x, y + LABEL.apart);
};

/** What a hand presses of a key, where it lies. */
export const partOf = (key: GlassKey, box: GlassBox): Part => ({
  ...box,
  id: key.id,
  says: key.words === undefined ? key.name : null,
  press: key.press,
  paint: (context, isLit) => paintKey(context, key, box, isLit),
});

/** Whatever changes a group's looks. */
export const saidBy = (groups: readonly GlassGroup[]): string =>
  groups
    .map((group) =>
      group
        .map((entry) =>
          isLabel(entry)
            ? `${entry.label}=${entry.value}`
            : [entry.id, entry.name, entry.icon, entry.words, entry.mark].join(
                ",",
              ) + String(entry.isOn),
        )
        .join(";"),
    )
    .join("|");

/** Lays groups of keys in one row, and says how wide it is. */
export const layRow = (
  context: CanvasRenderingContext2D,
  groups: readonly GlassGroup[],
): { width: number; placed: readonly Placed[] } => {
  const placed: Placed[] = [];
  let x = 0;

  for (const [index, group] of groups.entries()) {
    if (index > 0) x += GROUP_GAP - KEY.gap;
    for (const entry of group) {
      const width = widthOf(context, entry);

      placed.push({ x, width, entry });
      x += width + KEY.gap;
    }
  }

  return { width: Math.max(x - KEY.gap, 0), placed };
};

/** Puts a row that was laid where it goes. */
export const putRow = (
  placed: readonly Placed[],
  left: number,
  middleY: number,
): Pick<Layout, "parts"> & Required<Pick<Layout, "paint">> => ({
  parts: placed.flatMap(({ x, width, entry }) => {
    if (isLabel(entry)) return [];

    const height = entry.size ?? KEY.size;

    return partOf(entry, {
      x: left + x,
      y: middleY - height / 2,
      width,
      height,
    });
  }),
  paint: (context) => {
    for (const { x, width, entry } of placed) {
      if (isLabel(entry)) {
        paintLabel(context, entry, left + x + width / 2, middleY);
      }
    }
  },
});

export const BAR_HEIGHT = KEY.size + PADDING * 2;

/** A bar of glass, as long as its keys want it, round at its ends. */
export const layBar = (
  context: CanvasRenderingContext2D,
  groups: readonly GlassGroup[],
  boardWidth: number,
): Layout => {
  if (groups.length === 0) return { panes: [], parts: [] };

  const { width, placed } = layRow(context, groups);
  const across = Math.min(width + PADDING * 2, boardWidth);
  const x = (boardWidth - across) / 2;

  return {
    panes: [
      { x, y: 0, width: across, height: BAR_HEIGHT, radius: BAR_HEIGHT / 2 },
    ],
    ...putRow(placed, x + PADDING, BAR_HEIGHT / 2),
  };
};
