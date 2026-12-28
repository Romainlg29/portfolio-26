import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Vector3,
} from "three";
import { type HeightSquare, halfMetersOf } from "./heights";

/** How far round it a place's openness to the sky is judged, and the coast is felt. */
const ROUND_METERS = 300;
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
  cells: number,
  column: number,
  row: number,
): number => {
  const corners = cells + 1;
  const west = Math.min(Math.floor(column), cells - 1);
  const north = Math.min(Math.floor(row), cells - 1);
  const east = column - west;
  const south = row - north;
  const at = north * corners + west;

  return (
    (values[at]! * (1 - east) + values[at + 1]! * east) * (1 - south) +
    (values[at + corners]! * (1 - east) + values[at + corners + 1]! * east) *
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

  const { heights, cells, cellMeters } = square;
  const corners = cells + 1;
  const tops = new Float32Array(heights.length);
  const across = sun.x / -sun.z;
  const drop = (sun.y / -sun.z) * cellMeters;
  const readAround = (column: number, row: number): number => {
    if (!around) return 0;

    const { cells: farCells, cellMeters: farMeters } = around.square;
    const toFar = (place: number): number =>
      ((place - cells / 2) * cellMeters) / farMeters + farCells / 2;

    return readBetween(around.tops, farCells, toFar(column), toFar(row));
  };

  for (let row = 0; row < corners; row += 1) {
    for (let column = 0; column < corners; column += 1) {
      const from = column + across;
      const isInside = row > 0 && from >= 0 && from <= cells;
      let top = 0;

      if (isInside) {
        const west = Math.min(Math.floor(from), cells - 1);
        const at = (row - 1) * corners + west;
        const share = from - west;
        const left = Math.max(tops[at]!, heights[at]!);
        const right = Math.max(tops[at + 1]!, heights[at + 1]!);

        top = left * (1 - share) + right * share - drop;
      } else {
        top = readAround(column, row);
      }
      tops[row * corners + column] = Math.max(top, 0);
    }
  }

  return { tops, square };
};

/** Evens out values over some cells round each corner, by rows and by columns. */
const blur = (
  values: Float32Array,
  corners: number,
  round: number,
): Float32Array => {
  const pass = (from: Float32Array, step: number, lineStep: number) => {
    const to = new Float32Array(from.length);
    const width = round * 2 + 1;

    for (let line = 0; line < corners; line += 1) {
      const start = line * lineStep;
      const read = (index: number): number =>
        from[start + clamp(index, 0, corners - 1) * step]!;
      let sum = 0;

      for (let i = -round; i <= round; i += 1) sum += read(i);
      for (let i = 0; i < corners; i += 1) {
        to[start + i * step] = sum / width;
        sum += read(i + round + 1) - read(i - round);
      }
    }

    return to;
  };

  return pass(pass(values, 1, corners), corners, 1);
};

/**
 * What the light needs to know of the ground, a texel for each corner: which
 * way it leans east and south, how much of the sun gets there, and how open it
 * is to the sky. Where the sea is, the last tells how near the coast is.
 */
export const createShadeTexture = ({ tops, square }: Shadow): DataTexture => {
  const { heights, cells, cellMeters } = square;
  const corners = cells + 1;
  const round = Math.max(Math.round(ROUND_METERS / cellMeters), 2);
  const land = heights.map((height) => Math.max(height, 0));
  const landRound = blur(land, corners, round);
  const coastRound = blur(
    heights.map((height) => (height > 0 ? 1 : 0)),
    corners,
    round,
  );
  const data = new Uint8Array(corners * corners * 4);

  for (let row = 0; row < corners; row += 1) {
    const north = Math.max(row - 1, 0) * corners;
    const south = Math.min(row + 1, cells) * corners;

    for (let column = 0; column < corners; column += 1) {
      const west = Math.max(column - 1, 0);
      const east = Math.min(column + 1, cells);
      const at = row * corners + column;
      const height = land[at]!;
      const leanEast =
        (land[row * corners + west]! - land[row * corners + east]!) /
        (2 * cellMeters);
      const leanSouth =
        (land[north + column]! - land[south + column]!) / (2 * cellMeters);
      const length = Math.hypot(leanEast, 1, leanSouth);
      const sun = clamp(0.5 - (tops[at]! - height) / SHADOW_EDGE_METERS, 0, 1);
      const rise = (height - landRound[at]!) / (round * cellMeters);
      const openness =
        heights[at]! > 0 ? clamp(0.8 + rise, DEEPEST, 1) : coastRound[at]!;

      data[at * 4] = Math.round((leanEast / length) * 127.5 + 127.5);
      data[at * 4 + 1] = Math.round((leanSouth / length) * 127.5 + 127.5);
      data[at * 4 + 2] = Math.round(sun * 255);
      data[at * 4 + 3] = Math.round(openness * 255);
    }
  }

  const texture = new DataTexture(data, corners, corners);

  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return texture;
};

/** Where a place is on such a texture, from its metres off the middle. */
export const shadeScaleOf = (
  square: Pick<HeightSquare, "cells" | "cellMeters">,
) => ({
  scale: square.cells / (square.cells + 1) / (2 * halfMetersOf(square)),
  offset: 0.5,
});
