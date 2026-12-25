import type { Box } from "../cockpit/tile";

/** Where the controls are, right of the jet's plan. */
export const CONTROLS = { x: 272, y: 150, width: 412, gap: 12 } as const;

export const HALF = (CONTROLS.width - CONTROLS.gap) / 2;
/** Large, for a monitor seen across the desk. */
export const TILE_TEXT = 25;

export const boxAt = (
  column: 0 | 1,
  down: number,
  height: number,
  width: number = HALF,
): Box => ({
  x: CONTROLS.x + column * (HALF + CONTROLS.gap),
  y: CONTROLS.y + down,
  width,
  height,
});

export const percent = (value: number): string =>
  `${Math.round(value * 100)} %`;
