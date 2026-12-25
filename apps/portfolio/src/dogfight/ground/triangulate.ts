import { CELLS, CORNERS } from "./heights";

/** A corner that has to be in the mesh, however flat it is there. */
export const KEPT = Infinity;

type Mesh = {
  /** The corners it goes through, by their place in the square */
  corners: Uint32Array;
  /** Three for each triangle, by their place among `corners` */
  indices: Uint32Array;
};

/** Halvings from the whole square to half a cell: each second one halves a leg. */
const MOST_HALVINGS = Math.log2(CELLS) * 2;

/** Whether a triangle is to be there, by its three corners. */
export type IsWanted = (...corners: number[]) => boolean;

type Direction = readonly [across: number, down: number];

/** Towards the four corners round one that halving it once more leads to. */
const SLANTED: readonly Direction[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
const STRAIGHT: readonly Direction[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];

type Measured = { heights: Float32Array; errors: Float32Array };

/** A corner, in the middle of the longest side of the triangles it halves. */
type Middle = {
  column: number;
  row: number;
  /** From it to each end of that side, in corners */
  reach: number;
  /** The corners that need this one are so many cells away, or there are none */
  finerCells: number;
  directions: readonly Direction[];
};

const settle = (
  { heights, errors }: Measured,
  { column, row, reach, finerCells, directions }: Middle,
): void => {
  const at = row * CORNERS + column;
  const between = (heights[at - reach]! + heights[at + reach]!) / 2;
  let error = Math.max(errors[at]!, Math.abs(between - heights[at]!));

  for (const [across, down] of directions) {
    const x = column + across * finerCells;
    const y = row + down * finerCells;

    if (x >= 0 && y >= 0 && x <= CELLS && y <= CELLS) {
      error = Math.max(error, errors[y * CORNERS + x]!);
    }
  }
  errors[at] = error;
};

/** The middles of the sides of all squares of a size. */
const settleSides = (measured: Measured, side: number): void => {
  const half = side / 2;
  // There is nothing between the corners of a cell
  const finerCells = side > 2 ? side / 4 : 0;

  for (let row = 0; row <= CELLS; row += half) {
    const isAcross = row % side === 0;
    const reach = isAcross ? half : half * CORNERS;

    for (let column = isAcross ? half : 0; column <= CELLS; column += side) {
      settle(measured, {
        column,
        row,
        reach,
        finerCells,
        directions: SLANTED,
      });
    }
  }
};

/** The middles of those squares, which are cut towards the middle of a larger one. */
const settleSquares = (measured: Measured, side: number): void => {
  const half = side / 2;

  for (let row = half; row < CELLS; row += side) {
    for (let column = half; column < CELLS; column += side) {
      const isRising = ((row - half + column - half) / side) % 2 === 1;
      const reach = isRising ? half * CELLS : half * (CORNERS + 1);

      settle(measured, {
        column,
        row,
        reach,
        finerCells: half,
        directions: STRAIGHT,
      });
    }
  }
};

/**
 * How far off the ground would be without each corner, or without any that
 * needs it to be there. From the smallest triangles up, as each is half of a
 * larger one: "right-triangulated irregular networks", by Evans and others.
 */
const measure = (measured: Measured): void => {
  for (let side = 2; side <= CELLS; side *= 2) {
    settleSides(measured, side);
    settleSquares(measured, side);
  }
};

/**
 * Covers a square of ground with as few triangles as keep within some metres
 * of it, with no gaps between large ones and small ones.
 * @param errors What is known of each corner already: 0, or `KEPT`
 */
export const triangulate = (
  heights: Float32Array,
  errors: Float32Array,
  mostMetersOff: number,
  isWanted: IsWanted,
): Mesh => {
  const places = new Uint32Array(heights.length);
  const corners: number[] = [];
  const indices: number[] = [];

  measure({ heights, errors });

  const placeOf = (corner: number): number => {
    // Counted from 1, as 0 is for one that is not there yet
    if (places[corner] === 0) places[corner] = corners.push(corner);

    return places[corner]! - 1;
  };
  /** From start to end is the longest side, and the tip is across from it. */
  const split = (
    start: number,
    end: number,
    tip: number,
    halvings: number,
  ): void => {
    const middle = (start + end) / 2;

    if (halvings > 0 && errors[middle]! > mostMetersOff) {
      split(tip, start, middle, halvings - 1);
      split(end, tip, middle, halvings - 1);
    } else if (isWanted(start, end, tip)) {
      indices.push(placeOf(start), placeOf(end), placeOf(tip));
    }
  };
  const last = heights.length - 1;

  split(0, last, CELLS, MOST_HALVINGS);
  split(last, 0, last - CELLS, MOST_HALVINGS);

  return {
    corners: Uint32Array.from(corners),
    indices: Uint32Array.from(indices),
  };
};
