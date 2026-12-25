// A panorama of light as an 8 bit picture: the logarithm of each channel, a
// step of which is some 4 % of its light. The page's `environment.ts` reads it

import { EXRLoader } from "../../../apps/portfolio/node_modules/three/examples/jsm/loaders/EXRLoader.js";
import { DataUtils } from "../../../apps/portfolio/node_modules/three/build/three.module.js";
import sharp from "sharp";
import { toAvif } from "./pack/textures.js";

/** How far down the darks are told apart: to a thousandth. */
export const GAIN = 1000;
const QUALITY = 75;
const LARGEST_BYTE = 255;
const CHANNELS = 3;

/**
 * @param {Uint8Array} file An EXR
 * @returns {Promise<{ avif: Uint8Array, max: number }>}
 */
export const encodeEnvironment = async (file) => {
  const { data, width, height } = new EXRLoader().parse(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
  );
  const read = data.length / width / height;
  const light = new Float32Array(width * height * CHANNELS);

  for (let texel = 0; texel < width * height; texel += 1) {
    for (let channel = 0; channel < CHANNELS; channel += 1) {
      light[texel * CHANNELS + channel] = Math.max(0, DataUtils.fromHalfFloat(data[texel * read + channel]));
    }
  }

  const max = light.reduce((most, value) => Math.max(most, value));
  const stops = Math.log2(1 + GAIN * max);
  const levels = Uint8Array.from(light, (value) =>
    Math.round((Math.log2(1 + GAIN * value) / stops) * LARGEST_BYTE),
  );
  const image = sharp(levels, { raw: { width, height, channels: CHANNELS } });

  return { avif: await toAvif(image, QUALITY, false), max };
};
