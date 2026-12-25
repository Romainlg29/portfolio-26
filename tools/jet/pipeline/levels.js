// What each level may cost, and how finely it is stored. The triangles and the
// bytes are SPEC.md's; the draw calls and the texture memory are this file's

const KILOBYTE = 1000;
const MEGABYTE = 1000 * KILOBYTE;

/**
 * @typedef {object} Level
 * @property {number} triangles The most it may have
 * @property {number} bytes The largest file
 * @property {number} drawCalls The most, with every part shown
 * @property {number} textureMegabytes On the GPU, with mipmaps, uncompressed
 * @property {number} skinPixels The largest texture of the skin
 * @property {number} otherPixels The largest texture of anything else
 * @property {number} positionBits Across each mesh
 * @property {number} normalBits
 * @property {number} texcoordBits
 * @property {number} switchMeters How far off it is first seen
 */

/** @type {readonly Level[]} */
export const LEVELS = [
  {
    triangles: 400_000,
    bytes: 9 * MEGABYTE,
    // A cockpit's every switch and key moves by itself: the site binds them to
    // bones, and draws them by finish
    drawCalls: 490,
    textureMegabytes: 420,
    skinPixels: 4096,
    otherPixels: 2048,
    positionBits: 16,
    normalBits: 12,
    texcoordBits: 16,
    switchMeters: 0,
  },
  {
    triangles: 120_000,
    bytes: 3 * MEGABYTE,
    drawCalls: 435,
    textureMegabytes: 110,
    skinPixels: 2048,
    otherPixels: 512,
    positionBits: 16,
    normalBits: 10,
    texcoordBits: 14,
    switchMeters: 25,
  },
  {
    triangles: 30_000,
    bytes: 800 * KILOBYTE,
    drawCalls: 200,
    textureMegabytes: 28,
    skinPixels: 1024,
    otherPixels: 256,
    positionBits: 16,
    normalBits: 8,
    texcoordBits: 12,
    switchMeters: 80,
  },
  {
    triangles: 6_000,
    bytes: 220 * KILOBYTE,
    drawCalls: 20,
    textureMegabytes: 4,
    skinPixels: 512,
    otherPixels: 512,
    positionBits: 14,
    normalBits: 8,
    texcoordBits: 12,
    switchMeters: 500,
  },
  {
    triangles: 600,
    bytes: 40 * KILOBYTE,
    drawCalls: 1,
    textureMegabytes: 1,
    skinPixels: 256,
    otherPixels: 256,
    positionBits: 14,
    normalBits: 8,
    texcoordBits: 10,
    switchMeters: 2000,
  },
];

/** The missiles and trolleys, seen as closely as level 0. */
export const STORES = { ...LEVELS[0], triangles: 60_000, bytes: 2 * MEGABYTE, drawCalls: 60 };
