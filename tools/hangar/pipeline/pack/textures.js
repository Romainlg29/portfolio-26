// AVIF, which holds a picture as well as WebP does in half the bytes

const EFFORT = 6;

/**
 * @param {import("sharp").Sharp} image
 * @param {number} quality 50 is as near the source as WebP at 82
 * @param {boolean} isColor A map of numbers keeps every channel whole
 */
export const toAvif = (image, quality, isColor) =>
  image.avif({ quality, effort: EFFORT, chromaSubsampling: isColor ? "4:2:0" : "4:4:4" }).toBuffer();
