import type { Painter } from "@/consoles";
import type { PictureName } from "@/deck/board";
import type { Tile } from "../tile";
import { paintCard } from "./paintCard";

type CardTile = Pick<Tile, "id" | "spoken" | "box" | "text" | "activate"> & {
  picture: PictureName;
  note?: string;
  /** From 0 to 1, for a bar under its name */
  level?: number;
  isOn?: boolean;
  /** Whether it has a tick in its corner */
  isDone?: boolean;
};

const TICK = { inset: 12, size: 5 } as const;

const paintTick = (painter: Painter, { x, y, width }: Tile["box"]): void => {
  const right = x + width - TICK.inset;
  const middle = y + TICK.inset;
  const { size } = TICK;

  painter.stroke(
    [
      right - size,
      middle,
      right - size * 0.2,
      middle + size * 0.8,
      right + size,
      middle - size,
    ],
    "bright",
    2,
  );
};

/** A key of a jet's page as the menus have theirs: a picture and its name. */
export const cardTile = ({
  picture,
  note,
  level,
  isOn = false,
  isDone = false,
  ...tile
}: CardTile): Tile => {
  const paint = paintCard({ picture, note, level, scale: 1 });

  return {
    ...tile,
    value: null,
    isOn,
    look: "card",
    draw: (painter, drawn, isActive) => {
      paint(painter, drawn, isActive);
      if (isDone) paintTick(painter, drawn.box);
    },
  };
};
