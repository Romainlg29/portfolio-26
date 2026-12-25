import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Vector3,
} from "three";
import { CELLS, CORNERS, type HeightSquare, halfMetersOf } from "./heights";

/** How far round it a place's openness to the sky is judged, in cells. */
const ROUND_CELLS = 6;
/** Over which a shadow's edge goes from dark to light, metres up. */
const SHADOW_EDGE_METERS = 30;
const DEEPEST = 0.35;

/** How high the shadow reaches over each corner, in metres over the sea. */
export type Shadow = { tops: Float32Array; square: HeightSquare };

const clamp = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), most);

/** Reads heights between the corners. The place has to be in the square. */
const readBetween = (
  values: Float32Array,
  column: number,
  row: number,
): number => {
  const west = Math.min(Math.floor(column), CELLS - 1);
  const north = Math.min(Math.floor(row), CELLS - 1);
  const east = column - west;
  const south = row - north;
  const at = north * CORNERS + west;

  return (
    (values[at]! * (1 - east) + values[at + 1]! * east) * (1 - south) +
    (values[at + CORNERS]! * (1 - east) + values[at + CORNERS + 1]! * east) *
      south
  );
};

/**
 * Lets the mountains throw their shadows: from row to row away from the sun,
 * which stands in the north, each corner looks one row back.
 * @param around The shadows of the land beyond, for those that come in from there
 */
export const castShadows = (
  square: HeightSquare,
  sun: Vector3,
  around: Shadow | null,
): Shadow => {
  if (sun.z > -Math.abs(sun.x)) {
    throw new Error("Shadows are cast from the north: the sun is elsewhere");
  }

  const { heights, cellMeters } = square;
  const tops = new Float32Array(heights.length);
  const across = sun.x / -sun.z;
  const drop = (sun.y / -sun.z) * cellMeters;
  const readAround = (column: number, row: number): number => {
    if (!around) return 0;

    const scale = cellMeters / around.square.cellMeters;
    const toFar = (place: number): number =>
      (place - CELLS / 2) * scale + CELLS / 2;

    return readBetween(around.tops, toFar(column), toFar(row));
  };

  for (let row = 0; row < CORNERS; row += 1) {
    for (let column = 0; column < CORNERS; column += 1) {
      const from = column + across;
      const isInside = row > 0 && from >= 0 && from <= CELLS;
      let top = 0;

      if (isInside) {
        const west = Math.min(Math.floor(from), CELLS - 1);
        const at = (row - 1) * CORNERS + west;
        const share = from - west;
        const left = Math.max(tops[at]!, heights[at]!);
        const right = Math.max(tops[at + 1]!, heights[at + 1]!);

        top = left * (1 - share) + right * share - drop;
      } else {
        top = readAround(column, row);
      }
      tops[row * CORNERS + column] = Math.max(top, 0);
    }
  }

  return { tops, square };
};

/** Evens out values over the cells round each corner, by rows and by columns. */
const blur = (values: Float32Array): Float32Array => {
  const pass = (from: Float32Array, step: number, lineStep: number) => {
    const to = new Float32Array(from.length);
    const width = ROUND_CELLS * 2 + 1;

    for (let line = 0; line < CORNERS; line += 1) {
      const start = line * lineStep;
      const read = (index: number): number =>
        from[start + clamp(index, 0, CELLS) * step]!;
      let sum = 0;

      for (let i = -ROUND_CELLS; i <= ROUND_CELLS; i += 1) sum += read(i);
      for (let i = 0; i < CORNERS; i += 1) {
        to[start + i * step] = sum / width;
        sum += read(i + ROUND_CELLS + 1) - read(i - ROUND_CELLS);
      }
    }

    return to;
  };

  return pass(pass(values, 1, CORNERS), CORNERS, 1);
};

/**
 * What the light needs to know of the ground, a texel for each corner: which
 * way it leans east and south, how much of the sun gets there, and how open it
 * is to the sky. Where the sea is, the last tells how near the coast is.
 */
export const createShadeTexture = ({ tops, square }: Shadow): DataTexture => {
  const { heights, cellMeters } = square;
  const land = heights.map((height) => Math.max(height, 0));
  const landRound = blur(land);
  const coastRound = blur(heights.map((height) => (height > 0 ? 1 : 0)));
  const data = new Uint8Array(CORNERS * CORNERS * 4);

  for (let row = 0; row < CORNERS; row += 1) {
    const north = Math.max(row - 1, 0) * CORNERS;
    const south = Math.min(row + 1, CELLS) * CORNERS;

    for (let column = 0; column < CORNERS; column += 1) {
      const west = Math.max(column - 1, 0);
      const east = Math.min(column + 1, CELLS);
      const at = row * CORNERS + column;
      const height = land[at]!;
      const leanEast =
        (land[row * CORNERS + west]! - land[row * CORNERS + east]!) /
        (2 * cellMeters);
      const leanSouth =
        (land[north + column]! - land[south + column]!) / (2 * cellMeters);
      const length = Math.hypot(leanEast, 1, leanSouth);
      const sun = clamp(0.5 - (tops[at]! - height) / SHADOW_EDGE_METERS, 0, 1);
      const rise = (height - landRound[at]!) / (ROUND_CELLS * cellMeters);
      const openness =
        heights[at]! > 0 ? clamp(0.8 + rise, DEEPEST, 1) : coastRound[at]!;

      data[at * 4] = Math.round((leanEast / length) * 127.5 + 127.5);
      data[at * 4 + 1] = Math.round((leanSouth / length) * 127.5 + 127.5);
      data[at * 4 + 2] = Math.round(sun * 255);
      data[at * 4 + 3] = Math.round(openness * 255);
    }
  }

  const texture = new DataTexture(data, CORNERS, CORNERS);

  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return texture;
};

/** Where a place is on such a texture, from its metres off the middle. */
export const shadeScaleOf = (square: HeightSquare) => ({
  scale: CELLS / CORNERS / (2 * halfMetersOf(square)),
  offset: 0.5,
});
