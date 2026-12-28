import type { PictureName } from "@/deck/board";
import type { Tile } from "../tile";
import { paintCard } from "./paintCard";

type CardTile = Pick<Tile, "id" | "spoken" | "box" | "text" | "activate"> & {
  picture: PictureName;
  note?: string;
  /** From 0 to 1, for a bar under its name */
  level?: number;
  isOn?: boolean;
};

/** A key of a jet's page as the menus have theirs: a picture and its name. */
export const cardTile = ({
  picture,
  note,
  level,
  isOn = false,
  ...tile
}: CardTile): Tile => {
  return {
    ...tile,
    value: null,
    isOn,
    look: "card",
    draw: paintCard({ picture, note, level, scale: 1 }),
  };
};
