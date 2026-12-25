// What each level may cost, and how finely it is stored. The triangles and the
// bytes are SPEC.md's; the draw calls and the texture memory are this file's

const KILOBYTE = 1000;
const MEGABYTE = 1000 * KILOBYTE;

/**
 * @typedef {object} Level
 * @property {number} triangles The most it may have
 * @property {number} bytes The largest download, compressed with brotli
 * @property {number} drawCalls The most, with every part shown
 * @property {number} textureMegabytes On the GPU, with mipmaps, uncompressed
 * @property {number} skinPixels The largest texture of the skin
 * @property {number} otherPixels The largest texture of anything else
 * @property {number} textureQuality AVIF's
 * @property {number} positionExponent Of two, metres: the step of a large part
 * @property {number} partExponent Of two: a small part has as many steps across
 * @property {number} texcoordExponent Of two, the step of a texture's side
 * @property {number} colorStep Of 255: how finely a point's tint and shade are told
 * @property {number} normalBits Of each of a direction's two numbers
 * @property {number} [skinTriangles] Of the skin it takes from level 0: Blender's
 *   own has dents where a lamp is seen in it
 * @property {number} switchMeters How far off it is first seen
 * @property {boolean} [hasPlainCockpit] Whether its cockpit has no textures:
 *   the page only shows it through a shut canopy
 * @property {boolean} [isPlan] Whether it is only traced, and has no finish
 */

/** @type {readonly Level[]} */
export const LEVELS = [
  {
    triangles: 400_000,
    bytes: 4 * MEGABYTE,
    // A cockpit's every switch and key moves by itself: the site binds them to
    // bones, and draws them by finish
    drawCalls: 490,
    textureMegabytes: 420,
    skinPixels: 4096,
    otherPixels: 2048,
    textureQuality: 55,
    positionExponent: -13,
    partExponent: 12,
    texcoordExponent: -14,
    colorStep: 1,
    normalBits: 8,
    switchMeters: 0,
  },
  {
    triangles: 120_000,
    bytes: 1.3 * MEGABYTE,
    drawCalls: 435,
    textureMegabytes: 110,
    skinPixels: 2048,
    otherPixels: 512,
    textureQuality: 52,
    positionExponent: -13,
    partExponent: 13,
    texcoordExponent: -13,
    colorStep: 1,
    normalBits: 10,
    skinTriangles: 27_000,
    switchMeters: 25,
  },
  {
    triangles: 34_000,
    bytes: 260 * KILOBYTE,
    drawCalls: 200,
    textureMegabytes: 28,
    skinPixels: 1024,
    otherPixels: 256,
    textureQuality: 38,
    positionExponent: -11,
    partExponent: 12,
    texcoordExponent: -11,
    colorStep: 3,
    normalBits: 10,
    skinTriangles: 14_600,
    hasPlainCockpit: true,
    switchMeters: 80,
  },
  {
    triangles: 6_000,
    bytes: 110 * KILOBYTE,
    drawCalls: 20,
    textureMegabytes: 4,
    skinPixels: 512,
    otherPixels: 512,
    textureQuality: 38,
    positionExponent: -9,
    partExponent: 10,
    texcoordExponent: -11,
    colorStep: 3,
    normalBits: 8,
    switchMeters: 500,
  },
  {
    triangles: 600,
    bytes: 15 * KILOBYTE,
    drawCalls: 1,
    textureMegabytes: 1,
    skinPixels: 256,
    otherPixels: 256,
    textureQuality: 38,
    positionExponent: -9,
    partExponent: 10,
    texcoordExponent: -10,
    colorStep: 3,
    normalBits: 8,
    switchMeters: 2000,
  },
];

/** Level 3 for the test bench's plan, which is traced off its edges. */
export const PLAN = { ...LEVELS[3], bytes: 30 * KILOBYTE, positionExponent: -11, partExponent: 12, isPlan: true };

/** The missiles and trolleys, seen as closely as level 0. */
export const STORES = { ...LEVELS[0], triangles: 60_000, bytes: 300 * KILOBYTE, drawCalls: 60 };
