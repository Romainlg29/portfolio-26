import type { Painter } from "@/consoles";
import type { Shade } from "@/consoles/theme";
import type { StoreKind } from "../../../hardpoints";
import type { Box } from "../../tile";
import { area, missile, type Place } from "./marks";

type Look = Place & { shade: Shade };
type Draw = (painter: Painter, look: Look) => void;

/** What the stores are drawn in, each nose up with its middle at its place. */
const HEIGHT = 84;
const APART = 26;
/** Clear on either side of what is drawn, of a whole store's width. */
const MARGIN = 0.8;

const bomb: Draw = (painter, { x, y, shade }) => {
  area(painter, shade, (path) => {
    path.moveTo(x - 6, y + 16);
    path.lineTo(x - 6, y - 10);
    path.quadraticCurveTo(x - 6, y - 22, x, y - 30);
    path.quadraticCurveTo(x + 6, y - 22, x + 6, y - 10);
    path.lineTo(x + 6, y + 16);
    path.lineTo(x + 12, y + 30);
    path.lineTo(x - 12, y + 30);
  });
};

const tank: Draw = (painter, { x, y, shade }) =>
  area(painter, shade, (path) => path.ellipse(x, y, 11, 40, 0, 0, Math.PI * 2));

const cruise: Draw = (painter, { x, y, shade }) =>
  area(painter, shade, (path) => {
    path.moveTo(x - 6, y - 32);
    path.quadraticCurveTo(x, y - 44, x + 6, y - 32);
    path.lineTo(x + 6, y - 8);
    path.lineTo(x + 24, y + 6);
    path.lineTo(x + 24, y + 12);
    path.lineTo(x + 6, y + 8);
    path.lineTo(x + 6, y + 30);
    path.lineTo(x + 14, y + 40);
    path.lineTo(x - 14, y + 40);
    path.lineTo(x - 6, y + 30);
    path.lineTo(x - 6, y + 8);
    path.lineTo(x - 24, y + 12);
    path.lineTo(x - 24, y + 6);
    path.lineTo(x - 6, y - 8);
  });

const DRAWN: Readonly<Record<StoreKind, Draw>> = {
  aam_long_range: (painter, look) =>
    missile(painter, { ...look, length: HEIGHT }),
  aam_short_range: (painter, look) =>
    missile(painter, { ...look, length: HEIGHT * 0.7 }),
  gbu_small: bomb,
  fuel_tank: tank,
  cruise_missile: cruise,
};

/** Draws stores side by side, as large as a box has room for them. */
export const paintStores = (
  painter: Painter,
  kinds: readonly StoreKind[],
  { x, y, width, height }: Box,
  shade: Shade,
): void => {
  const { context } = painter;
  const wide = (kinds.length + MARGIN) * APART;
  const scale = Math.min(width / wide, height / HEIGHT);

  context.save();
  context.translate(x + width / 2, y + height / 2);
  context.scale(scale, scale);
  for (const [index, kind] of kinds.entries()) {
    const place = (index - (kinds.length - 1) / 2) * APART;

    DRAWN[kind](painter, { x: place, y: 0, shade });
  }
  context.restore();
};
