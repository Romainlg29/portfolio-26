import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";

const TEXELS = 128;
const COUNT = TEXELS * TEXELS;
/** How many times noise is smoothed for each size of ripple, small to large. */
const SMOOTHINGS = [2, 5, 14] as const;
/** Of a slope's or a sheen's spread, what fills a byte. */
const BYTE_SPREAD = 3;

/** The same floor at each visit. */
const createNoise = (): Float32Array => {
  let state = 7;

  return Float32Array.from({ length: COUNT }, () => {
    state = (state * 16807) % 2147483647;

    return state / 2147483647 - 0.5;
  });
};

const wrap = (place: number): number => (place + TEXELS) % TEXELS;

/** Brings a tile's spread to 1. */
const level = (tile: Float32Array): Float32Array => {
  const spread = Math.sqrt(
    tile.reduce((sum, value) => sum + value * value, 0) / COUNT,
  );

  return tile.map((value) => value / spread);
};

/** The sum of the texels a step away on both sides, the first one times a sign. */
const addSides = (
  source: Float32Array,
  target: Float32Array,
  step: { x: number; y: number },
  sign: 1 | -1,
): void => {
  for (let y = 0; y < TEXELS; y += 1) {
    const row = y * TEXELS;
    const before = wrap(y - step.y) * TEXELS;
    const after = wrap(y + step.y) * TEXELS;

    for (let x = 0; x < TEXELS; x += 1) {
      target[row + x]! +=
        source[before + wrap(x - step.x)]! * sign +
        source[after + wrap(x + step.x)]!;
    }
  }
};

const ACROSS = { x: 1, y: 0 };
const DOWN = { x: 0, y: 1 };

const smooth = (source: Float32Array): Float32Array => {
  const target = source.map((value) => value * 4);

  addSides(source, target, ACROSS, 1);
  addSides(source, target, DOWN, 1);

  return target.map((value) => value / 8);
};

const slopesOf = (
  heights: Float32Array,
  step: { x: number; y: number },
): Float32Array => {
  const slopes = new Float32Array(COUNT);

  addSides(heights, slopes, step, -1);

  return level(slopes);
};

/** Ripples of a few sizes, each as steep as the others. */
const createHeights = (): Float32Array => {
  const heights = new Float32Array(COUNT);
  let noise = createNoise();
  let done = 0;

  for (const smoothings of SMOOTHINGS) {
    for (; done < smoothings; done += 1) {
      noise = smooth(noise);
    }

    const ripples = level(noise);
    const size = Math.sqrt(smoothings);

    for (let i = 0; i < COUNT; i += 1) heights[i]! += ripples[i]! * size;
  }

  return level(heights);
};

const toByte = (spread: number): number =>
  Math.min(255, Math.max(0, Math.round((spread / BYTE_SPREAD) * 127 + 128)));

/**
 * A tile of small ripples: their slopes across and down, then how dull they
 * are. The floor's own bumps are three steps of a byte high, and so gave its
 * reflection the edges of their compression.
 */
export const createRipples = (): DataTexture => {
  const heights = createHeights();
  const across = slopesOf(heights, ACROSS);
  const down = slopesOf(heights, DOWN);
  const bytes = new Uint8Array(COUNT * 4);

  for (let i = 0; i < COUNT; i += 1) {
    bytes[i * 4] = toByte(across[i]!);
    bytes[i * 4 + 1] = toByte(down[i]!);
    bytes[i * 4 + 2] = toByte(heights[i]!);
    bytes[i * 4 + 3] = 255;
  }

  const ripples = new DataTexture(bytes, TEXELS, TEXELS);

  ripples.wrapS = RepeatWrapping;
  ripples.wrapT = RepeatWrapping;
  ripples.magFilter = LinearFilter;
  ripples.minFilter = LinearMipmapLinearFilter;
  ripples.generateMipmaps = true;
  // Seen nearly level, they would blur into none
  ripples.anisotropy = 4;
  ripples.needsUpdate = true;

  return ripples;
};
