import type { Board, BoardEntry, BoardGroup, BoardKey } from "@/deck/board";
import type { Box } from "../tile";

/** Where a board goes on the screen, in its units. */
export type Room = Box & {
  /** Whether what it is called has a place of its own */
  hasTitle: boolean;
  /** How much larger all of it is written than elsewhere */
  scale?: number;
};

export type PlacedKey = { key: BoardKey; box: Box };
export type PlacedText = { text: string; x: number; y: number };
export type PlacedEntry = { entry: BoardEntry; box: Box };

export type BoardLayout = {
  title: PlacedText | null;
  keys: readonly PlacedKey[];
  lines: readonly (PlacedText & { isAlert: boolean })[];
  labels: readonly PlacedText[];
  entries: readonly PlacedEntry[];
};

export const LINE_SIZE = 12;
export const TITLE_SIZE = 18;
const LINE_HEIGHT = 15;
const LABEL_HEIGHT = 13;
/** The widest that a letter is on average, of its size */
const LETTER_SHARE = 0.56;
const GAP = 5;
/** Under the words */
const LINES_GAP = 5;
const TAB_HEIGHT = 25;
const TITLE_WIDTH = 170;
/** Between groups side by side */
const ASIDE_GAP = 16;
const TALLEST_KEY = { wide: 42, compact: 34 } as const;

/** The full screen of a jet that flies, and the middle of it for a phone. */
export const FLYING_ROOM: Room = {
  x: 20,
  y: 12,
  width: 680,
  height: 202,
  hasTitle: true,
};
export const COMPACT_ROOM: Room = {
  x: 230,
  y: 7,
  width: 260,
  height: 211,
  hasTitle: false,
};
/** The same for a phone that is held sideways. */
export const SIDEWAYS_ROOM: Room = { ...COMPACT_ROOM, x: 160, width: 400 };
/** For a headset, whose picture is coarser than a page's. */
export const WORN_ROOM: Room = { ...FLYING_ROOM, scale: 1.2 };
/** Under the hangar's own tabs, and above the master arm's line. */
export const HANGAR_ROOM: Room = {
  x: 20,
  y: 45,
  width: 680,
  height: 153,
  hasTitle: false,
};

/** Breaks words into lines, by how wide letters are at most. */
export const wrap = (text: string, width: number): readonly string[] => {
  const most = Math.floor(width / (LINE_SIZE * LETTER_SHARE));
  const lines: string[] = [];
  let line = "";

  for (const word of text.split(" ")) {
    if (line !== "" && line.length + word.length + 1 > most) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }

  return [...lines, line];
};

/** Groups that share a line, each as wide as its columns ask for. */
const inBands = (
  groups: readonly BoardGroup[],
  isCompact: boolean,
): readonly (readonly BoardGroup[])[] => {
  const bands: BoardGroup[][] = [];

  for (const group of groups) {
    if (group.keys.length === 0) continue;
    if (group.isBeside === true && !isCompact && bands.length > 0) {
      bands.at(-1)!.push(group);
    } else bands.push([group]);
  }

  return bands;
};

const rowsOf = ({ keys, columns }: BoardGroup): number =>
  Math.ceil(keys.length / columns);

const rowsOfBand = (band: readonly BoardGroup[]): number =>
  Math.max(...band.map((group) => rowsOf(group)));

const hasLabel = (band: readonly BoardGroup[]): boolean =>
  band.some(({ label }) => label !== undefined);

/** Puts keys in rows of as many as there are columns. */
const placeKeys = (
  keys: readonly BoardKey[],
  columns: number,
  { x, y, width, height }: Box,
): readonly PlacedKey[] => {
  const wide = (width - GAP * (columns - 1)) / columns;

  return keys.map((key, index) => ({
    key,
    box: {
      x: x + (index % columns) * (wide + GAP),
      y: y + Math.floor(index / columns) * (height + GAP),
      width: wide,
      height,
    },
  }));
};

const placeGroups = (
  { groups, isCompact }: Board,
  room: Box,
): Pick<BoardLayout, "keys" | "labels"> => {
  const bands = inBands(groups, isCompact);
  const rowCount = bands.reduce((sum, band) => sum + rowsOfBand(band), 0);
  const labelCount = bands.filter((band) => hasLabel(band)).length;
  const free = room.height - labelCount * LABEL_HEIGHT + GAP;
  const height = Math.min(
    free / Math.max(rowCount, 1) - GAP,
    isCompact ? TALLEST_KEY.compact : TALLEST_KEY.wide,
  );
  const keys: PlacedKey[] = [];
  const labels: PlacedText[] = [];
  let { y } = room;

  for (const band of bands) {
    const columns = band.reduce((sum, group) => sum + group.columns, 0);
    const wide = room.width - ASIDE_GAP * (band.length - 1);
    const top = hasLabel(band) ? y + LABEL_HEIGHT : y;
    let { x } = room;

    for (const group of band) {
      const width = (wide * group.columns) / columns;

      if (group.label !== undefined) {
        labels.push({ text: group.label, x, y: y + LABEL_HEIGHT / 2 - 1 });
      }
      keys.push(
        ...placeKeys(group.keys, group.columns, { x, y: top, width, height }),
      );
      x += width + ASIDE_GAP;
    }
    y = top + rowsOfBand(band) * (height + GAP);
  }

  return { keys, labels };
};

const placeEntries = (
  { entries, isCompact }: Board,
  { x, y, width }: Box,
): readonly PlacedEntry[] => {
  const columns = isCompact ? 1 : 2;
  const rows = Math.ceil(entries.length / columns);
  const wide = (width - ASIDE_GAP * 2 * (columns - 1)) / columns;

  return entries.map((entry, index) => ({
    entry,
    box: {
      x: x + Math.floor(index / rows) * (wide + ASIDE_GAP * 2),
      y: y + (index % rows) * LINE_HEIGHT,
      width: wide,
      height: LINE_HEIGHT,
    },
  }));
};

/** Finds each thing of a board its place: tabs, words, a table, and keys. */
const layOut = (board: Board, room: Room): BoardLayout => {
  const { title, tabs, alert, entries } = board;
  const { x, width } = room;
  const titleWidth = room.hasTitle ? TITLE_WIDTH : 0;
  const hasHead = room.hasTitle || tabs.length > 0;
  const tabRow = {
    x: x + titleWidth,
    y: room.y,
    width: width - titleWidth,
    height: TAB_HEIGHT,
  };
  const words = [
    // Without a place of its own, and with no tab to say it, it is a line
    ...(room.hasTitle || tabs.length > 0 ? [] : [title]),
    ...board.lines,
  ].flatMap((line) => wrap(line, width));
  const alerts = alert === null ? [] : wrap(alert, width);
  let y = room.y + (hasHead ? TAB_HEIGHT + GAP : 0);
  const lines = [...alerts, ...words].map((text, index) => ({
    text,
    x,
    y: y + (index + 0.5) * LINE_HEIGHT,
    isAlert: index < alerts.length,
  }));

  y += lines.length * LINE_HEIGHT + (lines.length > 0 ? LINES_GAP : 0);

  const placed = placeEntries(board, { ...room, y });
  const last = placed.reduce(
    (most, { box }) => Math.max(most, box.y + box.height),
    y,
  );

  if (entries.length > 0) y = last + GAP;

  const groups = placeGroups(board, {
    ...room,
    y,
    height: room.y + room.height - y,
  });

  return {
    title: room.hasTitle
      ? { text: title, x, y: room.y + TAB_HEIGHT / 2 }
      : null,
    keys: [
      ...placeKeys(tabs, Math.max(tabs.length, 1), tabRow),
      ...groups.keys,
    ],
    labels: groups.labels,
    lines,
    entries: placed,
  };
};

/** Lays out in a room that is as much smaller, and enlarges what comes of it. */
export const layOutBoard = (board: Board, room: Room): BoardLayout => {
  const { scale = 1 } = room;

  if (scale === 1) return layOut(board, room);

  const enlarge = (length: number): number => length * scale;
  const place = <Placed extends { x: number; y: number }>(
    placed: Placed,
  ): Placed => ({
    ...placed,
    x: room.x + enlarge(placed.x - room.x),
    y: room.y + enlarge(placed.y - room.y),
  });
  const placeBox = <Placed extends { box: Box }>(placed: Placed): Placed => ({
    ...placed,
    box: {
      ...place(placed.box),
      width: enlarge(placed.box.width),
      height: enlarge(placed.box.height),
    },
  });
  const { title, keys, lines, labels, entries } = layOut(board, {
    ...room,
    width: room.width / scale,
    height: room.height / scale,
  });

  return {
    title: title && place(title),
    keys: keys.map((key) => placeBox(key)),
    lines: lines.map((line) => place(line)),
    labels: labels.map((label) => place(label)),
    entries: entries.map((entry) => placeBox(entry)),
  };
};
