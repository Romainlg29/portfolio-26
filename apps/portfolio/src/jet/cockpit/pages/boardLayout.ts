import type { Board, BoardEntry, BoardGroup, BoardKey } from "@/deck/board";
import type { Box } from "../tile";

/** Where a board goes on the screen, in its units. */
export type Room = Box & {
  /** How much larger all of it is written than elsewhere */
  scale?: number;
};

export type PlacedKey = { key: BoardKey; box: Box };
export type PlacedText = { text: string; x: number; y: number };
export type PlacedEntry = { entry: BoardEntry; box: Box };

export type BoardLayout = {
  title: PlacedText;
  /** The right end of the marks for the steps, or null without room for them */
  steps: { x: number; y: number } | null;
  hero: { picture: Box | null; text: PlacedText } | null;
  keys: readonly PlacedKey[];
  lines: readonly (PlacedText & { isAlert: boolean })[];
  labels: readonly PlacedText[];
  /** The numbers of the hero */
  figures: readonly PlacedEntry[];
  entries: readonly PlacedEntry[];
  /** Where the best pilots stand, if they are shown */
  pilots: Box | null;
};

export const LINE_SIZE = 12;
export const TITLE_SIZE = 17;
export const HERO_SIZE = 30;
const LINE_HEIGHT = 15;
const LABEL_HEIGHT = 13;
/** The widest that a letter is on average, of its size */
const LETTER_SHARE = 0.56;
const GAP = 5;
/** Under the words */
const LINES_GAP = 5;
const HEAD_HEIGHT = 26;
const HEAD_GAP = 7;
const TAB_HEIGHT = 22;
/** A single one has as much of the row as one of four. */
const LONE_TAB_SHARE = 4;
const BACK_WIDTH = { wide: 84, compact: 50 } as const;
const HERO_HEIGHT = 40;
const FIGURE_HEIGHT = 38;
const TALLEST_CARD = 180;
/** Between groups side by side */
const ASIDE_GAP = 16;
const TALLEST_KEY = { wide: 42, compact: 34 } as const;

/** The full screen of a jet that flies, and the middle of it for a phone. */
export const FLYING_ROOM: Room = {
  x: 20,
  y: 12,
  width: 680,
  height: 202,
};
export const COMPACT_ROOM: Room = {
  x: 230,
  y: 7,
  width: 260,
  height: 211,
};
/** The same for a phone that is held sideways. */
export const SIDEWAYS_ROOM: Room = { ...COMPACT_ROOM, x: 160, width: 400 };
/** For a headset, whose picture is coarser than a page's. */
export const WORN_ROOM: Room = { ...FLYING_ROOM, scale: 1.2 };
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

const hasCards = (band: readonly BoardGroup[]): boolean =>
  band.some(({ keys }) => keys[0]?.picture !== undefined);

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

/** A card fills what there is, and any other key has a height that suits it. */
const heightsOf = (
  bands: readonly (readonly BoardGroup[])[],
  { isCompact }: Board,
  height: number,
): { card: number; key: number } => {
  const count = (group: readonly (readonly BoardGroup[])[]): number =>
    group.reduce((sum, band) => sum + rowsOfBand(band), 0);
  const cards = count(bands.filter((band) => hasCards(band)));
  const others = count(bands) - cards;
  const labels = bands.filter((band) => hasLabel(band)).length;
  const free = height - labels * LABEL_HEIGHT + GAP;
  const key = Math.min(
    free / Math.max(cards + others, 1) - GAP,
    isCompact ? TALLEST_KEY.compact : TALLEST_KEY.wide,
  );

  return {
    key,
    card: Math.min(
      (free - others * (key + GAP)) / Math.max(cards, 1) - GAP,
      TALLEST_CARD,
    ),
  };
};

const placeGroups = (
  board: Board,
  room: Box,
): Pick<BoardLayout, "keys" | "labels"> => {
  const { isCompact, isSideways } = board;
  // Upright, cards go under each other, their pictures beside their names
  const bands = inBands(
    board.groups.map((group) =>
      hasCards([group]) && group.isSmall !== true && isCompact && !isSideways
        ? { ...group, columns: 1 }
        : group,
    ),
    isCompact,
  );
  const heights = heightsOf(bands, board, room.height);
  const keys: PlacedKey[] = [];
  const labels: PlacedText[] = [];
  let { y } = room;

  for (const band of bands) {
    const height = hasCards(band) ? heights.card : heights.key;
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

/** Side by side, each with as much of the row. */
const placeFigures = (
  { hero }: Board,
  { x, y, width }: Box,
): readonly PlacedEntry[] =>
  (hero?.figures ?? []).map((entry, index, { length }) => ({
    entry,
    box: {
      x: x + (index * width) / length,
      y,
      width: width / length,
      height: FIGURE_HEIGHT,
    },
  }));

/** The top row: what leads back, what is asked, and how far one is. */
const layOutHead = (
  { title, back, progress, isCompact, isSideways }: Board,
  { x, y, width }: Room,
): Pick<BoardLayout, "title" | "steps"> & { back: readonly PlacedKey[] } => {
  const backWidth = isCompact ? BACK_WIDTH.compact : BACK_WIDTH.wide;
  const middle = y + HEAD_HEIGHT / 2;

  return {
    title: {
      text: title,
      x: back ? x + backWidth + ASIDE_GAP : x,
      y: middle,
    },
    steps:
      progress && (!isCompact || isSideways)
        ? { x: x + width, y: middle }
        : null,
    back: back
      ? [{ key: back, box: { x, y, width: backWidth, height: HEAD_HEIGHT } }]
      : [],
  };
};

/** What a page is about, at the left, and the room that is left beside it. */
const layOutHero = (
  { hero, isCompact, isSideways }: Board,
  room: Box,
): { hero: BoardLayout["hero"]; rest: Box } => {
  if (!hero) return { hero: null, rest: room };

  const hasPicture = !isCompact || isSideways;
  const width = hasPicture ? Math.min(room.height * 1.5, room.width * 0.36) : 0;
  const x = room.x + (hasPicture ? width + ASIDE_GAP : 0);

  return {
    hero: {
      picture: hasPicture ? { ...room, width } : null,
      text: { text: hero.text, x, y: room.y + HERO_HEIGHT / 2 },
    },
    rest: {
      x,
      y: room.y + HERO_HEIGHT,
      width: room.x + room.width - x,
      height: room.height - HERO_HEIGHT,
    },
  };
};

const layOutLines = (
  { alert, lines }: Board,
  { x, y, width }: Box,
): BoardLayout["lines"] => {
  const alerts = alert === null ? [] : wrap(alert, width);
  const words = lines.flatMap((text) => wrap(text, width));

  return [...alerts, ...words].map((text, index) => ({
    text,
    x,
    y: y + (index + 0.5) * LINE_HEIGHT,
    isAlert: index < alerts.length,
  }));
};

/** Finds each thing of a board its place. */
const layOut = (board: Board, room: Room): BoardLayout => {
  const { tabs } = board;
  const { back, ...head } = layOutHead(board, room);
  const top = room.y + HEAD_HEIGHT + HEAD_GAP;
  const bottom = room.y + room.height;
  const tabTop = tabs.length > 0 ? bottom - TAB_HEIGHT : bottom;
  const { hero, rest } = layOutHero(board, {
    ...room,
    y: top,
    height: tabTop - (tabs.length > 0 ? HEAD_GAP : 0) - top,
  });
  const lines = layOutLines(board, rest);
  const under =
    rest.y + lines.length * LINE_HEIGHT + (lines.length > 0 ? LINES_GAP : 0);
  const figures = placeFigures(board, { ...rest, y: under });
  const placed = placeEntries(board, { ...rest, y: under });
  const last = [...figures, ...placed].reduce(
    (most, { box }) => Math.max(most, box.y + box.height + GAP),
    under,
  );
  const groups = placeGroups(board, {
    ...rest,
    y: last,
    height: rest.y + rest.height - last,
  });

  return {
    ...head,
    hero,
    keys: [
      ...back,
      ...placeKeys(tabs, tabs.length === 1 ? LONE_TAB_SHARE : tabs.length, {
        ...room,
        y: tabTop,
        height: TAB_HEIGHT,
      }),
      ...groups.keys,
    ],
    labels: groups.labels,
    lines,
    figures,
    entries: placed,
    pilots: board.pilots.length > 0 ? rest : null,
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
  const placed = layOut(board, {
    ...room,
    width: room.width / scale,
    height: room.height / scale,
  });
  const { title, steps, hero, keys, lines, labels, pilots } = placed;

  return {
    title: place(title),
    steps: steps && place(steps),
    hero: hero && {
      picture: hero.picture && placeBox({ box: hero.picture }).box,
      text: place(hero.text),
    },
    keys: keys.map((key) => placeBox(key)),
    lines: lines.map((line) => place(line)),
    labels: labels.map((label) => place(label)),
    figures: placed.figures.map((figure) => placeBox(figure)),
    entries: placed.entries.map((entry) => placeBox(entry)),
    pilots: pilots && placeBox({ box: pilots }).box,
  };
};
