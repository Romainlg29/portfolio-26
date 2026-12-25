/** Cells a side, as in `crates/combat/src/ground.rs`. */
export const CELLS = 512;
export const CORNERS = CELLS + 1;

/** A square of land about the middle of the arena, north up. */
export type HeightSquare = {
  /** Metres at the corners of the cells, row by row. Under 0 is the sea */
  heights: Float32Array;
  cellMeters: number;
};

/** The arena's own ground, and the coarser one that goes on round it. */
export type GroundHeights = { near: HeightSquare; far: HeightSquare };

/** How far from the middle a square reaches. */
export const halfMetersOf = ({ cellMeters }: HeightSquare): number =>
  (CELLS / 2) * cellMeters;
