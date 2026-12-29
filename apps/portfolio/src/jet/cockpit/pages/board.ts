import type { Painter } from "@/consoles";
import type { Board, BoardKey, BoardProgress } from "@/deck/board";
import { MOST_STARS } from "@/deck/lessons";
import { paintTile, type Tile } from "../tile";
import { paintCaps } from "./paintCaps";
import { paintCard } from "./paintCard";
import { paintPicture } from "./pictures/paintPicture";
import {
  type BoardLayout,
  COMPACT_ROOM,
  FLYING_ROOM,
  HERO_SIZE,
  layOutBoard,
  LINE_SIZE,
  type Room,
  SIDEWAYS_ROOM,
  TITLE_SIZE,
  WORN_ROOM,
} from "./boardLayout";
import { LABEL } from "./lines";
import { paintPilots } from "./paintPilots";

const LARGEST_NAME = 13;
const FIGURE_SIZE = 19;
/** With a value under it, a key needs this much of its height for each. */
const VALUE_SHARE = 0.38;

export const speakKey = ({
  name,
  note,
  value,
  stars,
  spoken,
  isOn,
}: BoardKey): string =>
  spoken ??
  `${name}${note === undefined ? "" : `: ${note}`}${value === undefined ? "" : `, ${value}`}${stars === undefined ? "" : `, ${stars} of ${MOST_STARS} stars`}${isOn === true ? ", on" : ""}`;

export const roomOf = ({ isCompact, isSideways, isWorn }: Board): Room => {
  if (isWorn) return WORN_ROOM;
  if (!isCompact) return FLYING_ROOM;

  return isSideways ? SIDEWAYS_ROOM : COMPACT_ROOM;
};

const lookOf = (key: BoardKey, isWorn: boolean): Tile["look"] => {
  if (key.picture || key.caps) return "card";

  return key.isMain === true && !isWorn ? "alarm" : "plain";
};

const drawOf = (
  { picture, note, level, stars, caps }: BoardKey,
  scale: number,
): Tile["draw"] => {
  if (picture) return paintCard({ picture, note, level, stars, scale });

  return caps && paintCaps(caps);
};

/** All of a board that can be pressed. */
export const boardTiles = (
  board: Board,
  room: Room,
  press: (id: string) => void,
): readonly Tile[] =>
  layOutBoard(board, room).keys.map(({ key, box }) => ({
    id: key.id,
    spoken: speakKey(key),
    box,
    // A card is a thing to read, and any other key a switch
    text: key.picture || key.caps ? key.name : key.name.toUpperCase(),
    value: key.value?.toUpperCase() ?? null,
    // In a headset the light of a bright key eats up its dark letters
    isOn:
      key.isOn === true ||
      (key.isMain === true && (board.isWorn || key.picture !== undefined)),
    textSize: Math.min(
      LARGEST_NAME * (room.scale ?? 1),
      box.height * (key.value === undefined ? 0.6 : VALUE_SHARE),
    ),
    look: lookOf(key, board.isWorn),
    draw: drawOf(key, room.scale ?? 1),
    activate: () => press(key.id),
  }));

const paintEntries = (
  painter: Painter,
  entries: BoardLayout["entries"],
  scale: number,
): void => {
  for (const { entry, box } of entries) {
    const y = box.y + box.height / 2;
    const shade = entry.isOwn === true ? "bright" : "body";

    painter.text(entry.name, box.x, y, {
      size: LINE_SIZE * scale,
      shade,
    });
    painter.text(entry.value, box.x + box.width, y, {
      size: (LINE_SIZE - 1) * scale,
      isMono: true,
      align: "right",
      shade,
    });
  }
};

const paintFigures = (
  painter: Painter,
  figures: BoardLayout["figures"],
  scale: number,
): void => {
  for (const { entry, box } of figures) {
    painter.text(entry.value, box.x, box.y + box.height * 0.38, {
      size: FIGURE_SIZE * scale,
      shade: "bright",
    });
    painter.text(entry.name, box.x, box.y + box.height * 0.82, {
      size: (LINE_SIZE - 2) * scale,
      shade: "dim",
    });
  }
};

const STEP = { width: 18, height: 4, gap: 5 } as const;

/** One mark for each step, bright as far as one is. */
const paintSteps = (
  painter: Painter,
  { at, count }: BoardProgress,
  { x, y }: NonNullable<BoardLayout["steps"]>,
  scale: number,
): void => {
  for (let i = 0; i < count; i += 1) {
    const width = STEP.width * scale;
    const left = x - (count - i) * (width + STEP.gap) + STEP.gap;

    painter.fillBox(
      { x: left, y: y - STEP.height / 2, width, height: STEP.height },
      i < at ? "bright" : "line",
    );
  }
};

/** The words of a board. Its keys are tiles, and drawn as those are. */
export const paintWords = (
  painter: Painter,
  board: Board,
  room: Room,
): void => {
  const { scale = 1 } = room;
  const placed = layOutBoard(board, room);
  const { title, steps, hero, lines, labels, entries, pilots } = placed;
  const titleSize = TITLE_SIZE * scale * (board.isCompact ? 0.8 : 1);

  painter.text(title.text, title.x, title.y, {
    size: titleSize,
    shade: "bright",
  });
  if (board.progress && steps) {
    paintSteps(painter, board.progress, steps, scale);
  }
  if (hero && board.hero) {
    painter.text(hero.text.text, hero.text.x, hero.text.y, {
      size: HERO_SIZE * scale,
      shade: board.hero.isBad === true ? "threat" : "bright",
    });
    if (hero.picture) paintPicture(painter, board.hero.picture, hero.picture);
  }
  for (const { text, x, y, isAlert } of lines) {
    painter.text(text, x, y, {
      size: LINE_SIZE * scale,
      shade: isAlert ? "threat" : "body",
    });
  }
  for (const { text, x, y } of labels) {
    painter.text(text.toUpperCase(), x, y, { ...LABEL, size: 10 * scale });
  }
  paintFigures(painter, placed.figures, scale);
  paintEntries(painter, entries, scale);
  if (pilots) paintPilots(painter, board.pilots, pilots);
};

/** A board that has all of the screen. */
export const paintBoard = (
  painter: Painter,
  board: Board,
  press: (id: string) => void,
): void => {
  const room = roomOf(board);

  paintWords(painter, board, room);
  for (const tile of boardTiles(board, room, press)) paintTile(painter, tile);
};
