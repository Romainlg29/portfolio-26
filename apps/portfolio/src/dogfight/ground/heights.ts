/** A square of land about the middle of the map, north up. */
export type HeightSquare = {
  /** Metres at the corners of the cells, row by row. Under 0 is the sea */
  heights: Float32Array;
  /** A side */
  cells: number;
  cellMeters: number;
};

/** The fine ground where the jets meet, and the coarser one of all the island. */
export type GroundHeights = { near: HeightSquare; far: HeightSquare };

/** How far from the middle a square reaches. */
export const halfMetersOf = ({
  cells,
  cellMeters,
}: Pick<HeightSquare, "cells" | "cellMeters">): number =>
  (cells / 2) * cellMeters;
