import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";
import { createRandom } from "./random";

const SIDE = 256;
/** Waves over the tile, longest first; each is whole numbers of waves. */
const WAVES = 34;
const SHORTEST = 26;
/** The wind, which most of them follow. */
const WIND_RADIANS = 0.7;
const SPREAD_RADIANS = 1.3;

type Wave = { across: number; along: number; phase: number; slope: number };

const drawWaves = (): Wave[] => {
  const random = createRandom(7);

  return Array.from({ length: WAVES }, (_none, index) => {
    const count = 1.5 + (SHORTEST * (index + random())) / WAVES;
    const angle = WIND_RADIANS + (random() - 0.5) * 2 * SPREAD_RADIANS;

    return {
      across: Math.round(Math.cos(angle) * count),
      along: Math.round(Math.sin(angle) * count),
      phase: random() * Math.PI * 2,
      slope: 1 / Math.sqrt(WAVES),
    };
  });
};

const toByte = (value: number): number =>
  Math.round(Math.min(Math.max(value * 0.5 + 0.5, 0), 1) * 255);

/** The slopes of a patch of sea that repeats, and in blue how high it is. */
export const createWaveTexture = (): DataTexture => {
  const data = new Uint8Array(SIDE * SIDE * 4);
  const waves = drawWaves();

  for (let row = 0; row < SIDE; row += 1) {
    for (let column = 0; column < SIDE; column += 1) {
      let slopeX = 0;
      let slopeZ = 0;
      let height = 0;

      for (const { across, along, phase, slope } of waves) {
        const turn =
          ((across * column + along * row) / SIDE) * Math.PI * 2 + phase;
        const length = Math.hypot(across, along) || 1;
        const steepness = Math.cos(turn) * slope;

        slopeX += (steepness * across) / length;
        slopeZ += (steepness * along) / length;
        height += (Math.sin(turn) * slope * 2) / Math.sqrt(length);
      }

      const at = (row * SIDE + column) * 4;

      data[at] = toByte(slopeX);
      data[at + 1] = toByte(slopeZ);
      data[at + 2] = toByte(height);
      data[at + 3] = 255;
    }
  }

  const texture = new DataTexture(data, SIDE, SIDE);

  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  return texture;
};
