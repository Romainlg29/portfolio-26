import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";
import { createShares } from "../scene/random";

const SIDE = 256;
const FIRST_CELLS = 4;
const OCTAVES = 6;
/** Steeper than this no slope is written. */
const STEEPEST = 0.12;

const smooth = (share: number): number => share * share * (3 - 2 * share);

/** Adds noise from a grid of random values that repeats at the edges. */
const addNoise = (
  field: Float32Array,
  cells: number,
  strength: number,
  random: () => number,
): void => {
  const values = Float32Array.from({ length: cells * cells }, random);

  for (let row = 0; row < SIDE; row += 1) {
    const y = (row / SIDE) * cells;
    const north = Math.floor(y);
    const south = smooth(y - north);
    const above = north * cells;
    const below = ((north + 1) % cells) * cells;

    for (let column = 0; column < SIDE; column += 1) {
      const x = (column / SIDE) * cells;
      const west = Math.floor(x);
      const next = (west + 1) % cells;
      const east = smooth(x - west);
      const top =
        values[above + west]! * (1 - east) + values[above + next]! * east;
      const bottom =
        values[below + west]! * (1 - east) + values[below + next]! * east;

      field[row * SIDE + column]! +=
        (top * (1 - south) + bottom * south - 0.5) * strength;
    }
  }
};

const toByte = (value: number): number =>
  Math.round(Math.min(Math.max(value * 0.5 + 0.5, 0), 1) * 255);

/**
 * Rough ground that repeats: the way it leans in red and green, and in blue
 * how high it is. It stands in for what the pictures from space are too coarse for.
 */
export const createRockTexture = (): DataTexture => {
  const random = createShares(5);
  const field = new Float32Array(SIDE * SIDE);
  const data = new Uint8Array(SIDE * SIDE * 4);

  for (let octave = 0; octave < OCTAVES; octave += 1) {
    addNoise(field, FIRST_CELLS * 2 ** octave, 0.6 ** octave, random);
  }

  const read = (row: number, column: number): number =>
    field[((row + SIDE) % SIDE) * SIDE + ((column + SIDE) % SIDE)]!;

  for (let row = 0; row < SIDE; row += 1) {
    for (let column = 0; column < SIDE; column += 1) {
      const at = (row * SIDE + column) * 4;
      const leanEast = read(row, column - 1) - read(row, column + 1);
      const leanSouth = read(row - 1, column) - read(row + 1, column);

      data[at] = toByte(leanEast / STEEPEST);
      data[at + 1] = toByte(leanSouth / STEEPEST);
      data[at + 2] = toByte(read(row, column) * 1.6);
      data[at + 3] = 255;
    }
  }

  const texture = new DataTexture(data, SIDE, SIDE);

  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return texture;
};
