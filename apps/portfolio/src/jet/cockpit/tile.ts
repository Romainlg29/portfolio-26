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
  activate: () => void;
};

/** One page: what can be pressed on it, and what is drawn round that. */
export type Page = {
  tiles: () => readonly Tile[];
  paint: (painter: Painter) => void;
};

/** Draws a tile, brighter under the pointer, and makes it answer. */
export const paintTile = (painter: Painter, tile: Tile): void => {
  const { id, box, text, value, isOn, textSize = 12, activate } = tile;
  const isActive = painter.isActive(id);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const shade = isActive || isOn ? "bright" : "body";

  if (isActive) painter.fillBox(box, "line");
  else if (isOn) painter.fillBox(box, "faint");
  painter.outline(box, isActive ? "bright" : isOn ? "body" : "line");

  const style = { size: textSize, isMono: true, align: "center" } as const;

  if (value === null) {
    painter.text(text, middle.x, middle.y + 0.5, { ...style, shade });
  } else {
    painter.text(text, middle.x, middle.y - textSize * 0.6, {
      ...style,
      size: textSize * 0.8,
      shade: "dim",
    });
    painter.text(value, middle.x, middle.y + textSize * 0.7, {
      ...style,
      shade,
    });
  }
  painter.press(id, box, activate);
};
