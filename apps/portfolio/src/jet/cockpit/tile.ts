import type { Painter } from "@/consoles";

export type Box = { x: number; y: number; width: number; height: number };

/** A place on a screen that answers: drawn, pressed, and read out. */
export type Tile = {
  id: string;
  /** What a screen reader says of it */
  spoken: string;
  box: Box;
  text: string;
  /** Under the text, or null for a tile that has none */
  value: string | null;
  isOn: boolean;
  textSize?: number;
  /** Whether it is written as the page's words are, not as a dial's */
  isPlain?: boolean;
  /** Filled bright for a state that must not be missed, red for a fire, or as a card is */
  look?: "plain" | "alarm" | "fire" | "card";
  /** Draws what is on it, for one that is more than its text */
  draw?: (painter: Painter, tile: Tile, isActive: boolean) => void;
  activate: () => void;
};

/** One page: what can be pressed on it, and what is drawn round that. */
export type Page = {
  tiles: () => readonly Tile[];
  paint: (painter: Painter) => void;
  /** For one that has neither the tabs nor the master arm round it */
  hasWholeScreen?: boolean;
  /** For a page that goes on by itself */
  live?: Live;
};

/** How often a page is drawn again while it is seen, and what of it. */
export type Live = {
  milliseconds: number;
  /** All that changes each time, or null for all of it */
  part: Box | null;
  /** All of it is drawn once in so many times */
  wholeEvery: number;
  /** Whether it goes on in the hangar too, where no track moves */
  isOnGround?: boolean;
};

/** For a page with a picture that moves, such as the radar that goes round. */
export const MOVING_PICTURE: Live = {
  milliseconds: 100,
  part: null,
  wholeEvery: 1,
  isOnGround: true,
};

/** Left clear on each side of a tile's text, of the tile's width. */
const MARGIN_SHARE = 0.06;
/** However large its value, a dial's name stays a label. */
const LARGEST_NAME = 12;

/** The size a tile's text is written at: its own, or as much as there is room for. */
const fitText = (
  painter: Painter,
  text: string,
  { size, isMono }: { size: number; isMono: boolean },
  width: number,
): number => {
  const room = width * (1 - MARGIN_SHARE * 2);
  const wide = painter.measure(text, { size, isMono });

  return wide > room ? (size * room) / wide : size;
};

const nameSize = (textSize: number, isPlain: boolean): number =>
  isPlain ? textSize * 0.8 : Math.min(textSize * 0.8, LARGEST_NAME);

const FOOT_HEIGHT = 3;

/** A card keeps its ground, which its picture is drawn for, and is underlined. */
const paintCardEdges = (painter: Painter, box: Box, isActive: boolean) => {
  painter.fillBox(box, "faint");
  if (isActive) {
    const y = box.y + box.height - FOOT_HEIGHT;

    painter.fillBox({ ...box, y, height: FOOT_HEIGHT }, "bright");
  }
};

/** Its ground and its outline, for how it stands. */
const paintEdges = (
  painter: Painter,
  { box, isOn, look }: Tile,
  isActive: boolean,
): void => {
  if (look === "card") paintCardEdges(painter, box, isActive);
  else if (look === "alarm") {
    painter.fillBox(box, isActive ? "bright" : "body");
  } else if (look === "fire") {
    painter.fillBox(box, isActive ? "bright" : "threat");
  } else if (isActive) painter.fillBox(box, "line");
  else if (isOn) painter.fillBox(box, "faint");
  painter.outline(box, isActive ? "bright" : isOn ? "body" : "line");
};

/** Its text, and its value under that. */
const paintFace = (painter: Painter, tile: Tile, isActive: boolean): void => {
  const {
    box,
    text,
    value,
    isOn,
    textSize = 12,
    isPlain = false,
    look = "plain",
  } = tile;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const isAlarm = look === "alarm" || look === "fire";
  const shade = isAlarm ? "screen" : isActive || isOn ? "bright" : "body";
  const isMono = !isPlain;
  const fit = (words: string, size: number) =>
    ({
      size: fitText(painter, words, { size, isMono }, box.width),
      isMono,
      align: "center",
    }) as const;

  if (value === null) {
    painter.text(text, middle.x, middle.y + 0.5, {
      ...fit(text, textSize),
      shade,
    });
  } else {
    // A large value leaves its name the top of the tile, and stays inside it
    const fall = Math.min(textSize * 0.7, box.height / 2 - textSize * 0.58);

    painter.text(text, middle.x, middle.y - textSize * 0.6, {
      ...fit(text, nameSize(textSize, isPlain)),
      shade: isAlarm ? shade : isActive || isPlain ? "body" : "dim",
    });
    painter.text(value, middle.x, middle.y + fall, {
      ...fit(value, textSize),
      shade,
    });
  }
};

/** Draws a tile, brighter under the pointer, and makes it answer. */
export const paintTile = (painter: Painter, tile: Tile): void => {
  const { id, box, activate, draw = paintFace } = tile;
  const isActive = painter.isActive(id);

  paintEdges(painter, tile, isActive);
  draw(painter, tile, isActive);
  painter.press(id, box, activate);
};
