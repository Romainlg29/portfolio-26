import type { Painter } from "@/consoles";
import type { Board, BoardKey } from "@/deck/board";
import { paintTile, type Tile } from "../tile";
import {
  type BoardLayout,
  COMPACT_ROOM,
  FLYING_ROOM,
  layOutBoard,
  LINE_SIZE,
  type Room,
  SIDEWAYS_ROOM,
  TITLE_SIZE,
  WORN_ROOM,
} from "./boardLayout";
import { LABEL } from "./lines";

const LARGEST_NAME = 13;
/** With a value under it, a key needs this much of its height for each. */
const VALUE_SHARE = 0.38;

export const speakKey = ({ name, value, spoken, isOn }: BoardKey): string =>
  spoken ??
  `${name}${value === undefined ? "" : `, ${value}`}${isOn === true ? ", on" : ""}`;

export const roomOf = ({ isCompact, isSideways, isWorn }: Board): Room => {
  if (isWorn) return WORN_ROOM;
  if (!isCompact) return FLYING_ROOM;

  return isSideways ? SIDEWAYS_ROOM : COMPACT_ROOM;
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
    text: key.name.toUpperCase(),
    value: key.value?.toUpperCase() ?? null,
    // In a headset the light of a bright key eats up its dark letters
    isOn: key.isOn === true || (board.isWorn && key.isMain === true),
    textSize: Math.min(
      LARGEST_NAME * (room.scale ?? 1),
      box.height * (key.value === undefined ? 0.6 : VALUE_SHARE),
    ),
    look: key.isMain === true && !board.isWorn ? "alarm" : "plain",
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

/** The words of a board. Its keys are tiles, and drawn as those are. */
export const paintWords = (
  painter: Painter,
  board: Board,
  room: Room,
): void => {
  const { scale = 1 } = room;
  const { title, lines, labels, entries } = layOutBoard(board, room);

  if (title) {
    painter.text(title.text, title.x, title.y, {
      size: TITLE_SIZE * scale,
      shade: "bright",
    });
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
  paintEntries(painter, entries, scale);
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
