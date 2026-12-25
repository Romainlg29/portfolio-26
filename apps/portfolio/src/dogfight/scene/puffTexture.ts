import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
} from "three";
import { createShares } from "./random";

const SIDE = 128;
const OCTAVES = 5;
const FIRST_CELLS = 3;

const smooth = (share: number): number => share * share * (3 - 2 * share);

/** Noise from a grid of random values, smooth between them. */
const createNoise = (cells: number, random: () => number) => {
  const side = cells + 1;
  const values = Float32Array.from({ length: side * side }, random);

  return (x: number, y: number): number => {
    const column = Math.min(Math.floor(x * cells), cells - 1);
    const row = Math.min(Math.floor(y * cells), cells - 1);
    const across = smooth(x * cells - column);
    const down = smooth(y * cells - row);
    const at = row * side + column;
    const top = values[at]! * (1 - across) + values[at + 1]! * across;
    const bottom =
      values[at + side]! * (1 - across) + values[at + side + 1]! * across;

    return top * (1 - down) + bottom * down;
  };
};

/** How thick a ball of vapour is, seen through: soft, and torn at its edge. */
export const createPuffTexture = (): DataTexture => {
  const random = createShares(11);
  const octaves = Array.from({ length: OCTAVES }, (_none, octave) =>
    createNoise(FIRST_CELLS * 2 ** octave, random),
  );
  const data = new Uint8Array(SIDE * SIDE);

  for (let row = 0; row < SIDE; row += 1) {
    for (let column = 0; column < SIDE; column += 1) {
      const x = (column + 0.5) / SIDE;
      const y = (row + 0.5) / SIDE;
      const reach = Math.hypot(x - 0.5, y - 0.5) * 2;
      let noise = 0;
      let share = 0.5;

      for (const octave of octaves) {
        noise += octave(x, y) * share;
        share /= 2;
      }

      const ball = Math.max(1 - reach * reach, 0);
      const thickness = Math.min(Math.max(ball * 1.5 - noise * 0.95, 0), 1);

      data[row * SIDE + column] = Math.round(smooth(thickness) * 255);
    }
  }

  const texture = new DataTexture(data, SIDE, SIDE, RedFormat);

  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  return texture;
};
