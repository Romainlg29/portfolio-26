import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";

const TEXELS = 256;
const COUNT = TEXELS * TEXELS;
const TURN = Math.PI * 2;
/** Of a slope's or a haze's spread, what fills a byte. */
const BYTE_SPREAD = 3;

/** Plane waves summed into a tile, each a whole number of times across it. */
type Swell = {
  waves: number;
  /** Times across the tile, at least and at most */
  slowest: number;
  fastest: number;
  /** How fast they weaken as they shorten: a power of their number */
  fall: number;
  /** How much longer they are down the tile than across, as a trowel goes */
  stretch: number;
};

/** Long and smooth: a short wave would fold a reflection over itself. */
const HEIGHTS: Swell = {
  waves: 22,
  slowest: 1,
  fastest: 6,
  fall: 2,
  stretch: 1.6,
};
/** Where the polish is a little duller, in clouds. */
const HAZE: Swell = {
  waves: 40,
  slowest: 3,
  fastest: 48,
  fall: 0.4,
  stretch: 2.6,
};

const SCRATCHES = 80;
/** Their length at least and what may be added, as shares of the tile. */
const SCRATCH_LENGTH = { least: 0.08, more: 0.35 };

type Random = () => number;

/** The same floor at each visit. */
const createRandom = (): Random => {
  let state = 7;

  return () => {
    state = (state * 16807) % 2147483647;

    return state / 2147483647;
  };
};

const wrap = (place: number): number => (place + TEXELS) % TEXELS;

/** Brings a tile's spread to 1. */
const level = (tile: Float32Array): Float32Array => {
  let sum = 0;

  for (let i = 0; i < COUNT; i += 1) sum += tile[i]! * tile[i]!;

  const spread = Math.sqrt(sum / COUNT);

  for (let i = 0; i < COUNT; i += 1) tile[i]! /= spread;

  return tile;
};

/** Adds one plane wave, by products: a sine a texel would hold up the load. */
const addWave = (
  tile: Float32Array,
  { across, down }: { across: number; down: number },
  { size, phase }: { size: number; phase: number },
): void => {
  const sines = new Float32Array(TEXELS);
  const cosines = new Float32Array(TEXELS);

  for (let x = 0; x < TEXELS; x += 1) {
    const angle = (TURN * across * x) / TEXELS + phase;

    sines[x] = Math.sin(angle) * size;
    cosines[x] = Math.cos(angle) * size;
  }

  for (let y = 0; y < TEXELS; y += 1) {
    const angle = (TURN * down * y) / TEXELS;
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const row = y * TEXELS;

    for (let x = 0; x < TEXELS; x += 1) {
      tile[row + x]! += sines[x]! * cosine + cosines[x]! * sine;
    }
  }
};

const createSwell = (
  { waves, slowest, fastest, fall, stretch }: Swell,
  random: Random,
): Float32Array => {
  const tile = new Float32Array(COUNT);

  for (let i = 0; i < waves; i += 1) {
    const times = slowest * (fastest / slowest) ** ((i + 0.5) / waves);
    const angle = random() * TURN;
    const across = Math.round(Math.cos(angle) * times);
    const down = Math.round((Math.sin(angle) * times) / stretch);

    if (across === 0 && down === 0) continue;

    addWave(
      tile,
      { across, down },
      { size: Math.hypot(across, down) ** -fall, phase: random() * TURN },
    );
  }

  return level(tile);
};

/** Hairlines, from a trolley or a boot: how dull each texel is, 0 to 1. */
const createScratches = (random: Random): Float32Array => {
  const tile = new Float32Array(COUNT);

  for (let i = 0; i < SCRATCHES; i += 1) {
    const angle = random() * TURN;
    const length =
      (SCRATCH_LENGTH.least + SCRATCH_LENGTH.more * random() ** 3) * TEXELS;
    const depth = 0.25 + 0.75 * random() ** 2;
    const bow = (random() - 0.5) * 0.3;
    let x = random() * TEXELS;
    let y = random() * TEXELS;

    for (let step = 0; step < length; step += 1) {
      const share = step / length;
      const heading = angle + bow * share;
      const texel = wrap(Math.floor(y)) * TEXELS + wrap(Math.floor(x));

      x = wrap(x + Math.cos(heading));
      y = wrap(y + Math.sin(heading));
      // Both its ends come out of nothing
      tile[texel] = Math.max(tile[texel]!, depth * Math.sin(share * Math.PI));
    }
  }

  return tile;
};

const toByte = (spread: number): number =>
  Math.min(255, Math.max(0, Math.round((spread / BYTE_SPREAD) * 127 + 128)));

/**
 * A tile of a polished floor: how its long waves lean across and down, then
 * how hazy it is, then its scratches. The floor's own bumps are three steps of
 * a byte high, and so gave its reflection the edges of their compression.
 */
export const createRipples = (): DataTexture => {
  const random = createRandom();
  const heights = createSwell(HEIGHTS, random);
  const haze = createSwell(HAZE, random);
  const scratches = createScratches(random);
  const across = new Float32Array(COUNT);
  const down = new Float32Array(COUNT);

  for (let y = 0; y < TEXELS; y += 1) {
    const row = y * TEXELS;

    for (let x = 0; x < TEXELS; x += 1) {
      const height = heights[row + x]!;

      across[row + x] = heights[row + wrap(x + 1)]! - height;
      down[row + x] = heights[wrap(y + 1) * TEXELS + x]! - height;
    }
  }

  const slopesAcross = level(across);
  const slopesDown = level(down);
  const bytes = new Uint8Array(COUNT * 4);

  for (let i = 0; i < COUNT; i += 1) {
    bytes[i * 4] = toByte(slopesAcross[i]!);
    bytes[i * 4 + 1] = toByte(slopesDown[i]!);
    bytes[i * 4 + 2] = toByte(haze[i]!);
    bytes[i * 4 + 3] = Math.round(scratches[i]! * 255);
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
