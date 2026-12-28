import type { Box } from "../cockpit/tile";

/** Where the controls are, right of the jet's plan. */
export const CONTROLS = {
  x: 264,
  y: 144,
  width: 420,
  height: 232,
  gap: 12,
} as const;

export const HALF = (CONTROLS.width - CONTROLS.gap) / 2;
/** Words start and end this far inside their box, whatever they are in. */
export const INSET = 10;

/** Large, for a monitor seen across the desk: three sizes, and no other. */
export const TEXT = { button: 24, body: 22, small: 19 } as const;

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

/** Three rows of switches share the height there is. */
const ROW_HEIGHT = Math.floor(CONTROLS.height / 3);

export const rowBox = (column: 0 | 1, row: number, width: number = HALF): Box =>
  boxAt(column, row * ROW_HEIGHT, ROW_HEIGHT, width);

export const percent = (value: number): string =>
  `${Math.round(value * 100)} %`;
