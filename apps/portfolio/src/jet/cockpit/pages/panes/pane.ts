import type { Painter } from "@/consoles";
import type { Blueprint } from "../../../blueprint";
import type { Box, Tile } from "../../tile";

/** A page in a part of the screen, as large as that part is. */
export type Pane = {
  tiles: (box: Box) => readonly Tile[];
  paint: (painter: Painter, box: Box, blueprint: Blueprint | null) => void;
};

/** From this width on, a part has room for words beside its picture. */
const WIDE = 300;

export const isWide = ({ width }: Box): boolean => width >= WIDE;
