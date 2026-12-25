// AVIF at the level's size and quality

import { EXTTextureAVIF } from "@gltf-transform/extensions";
import { listTextureSlots } from "@gltf-transform/functions";
import sharp from "sharp";
import { toAvif } from "../../hangar/pipeline/pack/textures.js";

const SKIN = /airframe|atlas/i;

sharp.concurrency(2);

const isSkin = (texture) => SKIN.test(texture.getName()) || SKIN.test(texture.getURI());

/** Slopes this many steps off level are noise, which would turn to blocks. */
const FLAT_STEPS = 2;
const LEVEL = 128;

/** Blocks in a normal map show in every reflection. */
const NORMAL_BONUS = 12;

const COLORS = ["baseColorTexture", "emissiveTexture"];

const isNormalMap = (texture) => listTextureSlots(texture).includes("normalTexture");
const isColor = (texture) => listTextureSlots(texture).every((slot) => COLORS.includes(slot));

/** Level where it nearly is, for a gleam to show no blocks there. */
const flatten = (data, channels) => {
  for (let at = 0; at < data.length; at += channels) {
    const isFlat =
      Math.abs(data[at] - LEVEL) <= FLAT_STEPS && Math.abs(data[at + 1] - LEVEL) <= FLAT_STEPS;

    if (isFlat) data.set([LEVEL, LEVEL, 255], at);
  }
};

const resized = async (texture, level) => {
  const most = isSkin(texture) ? level.skinPixels : level.otherPixels;
  const image = sharp(texture.getImage(), { limitInputPixels: false });
  const { width, height } = await image.metadata();
  const scale = Math.min(1, most / Math.max(width, height));

  return image
    .resize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), {
      kernel: "lanczos3",
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
};

/**
 * Compress every texture.
 * @param {import("@gltf-transform/core").Document} document
 * @param {import("./levels.js").Level} level
 * @returns {Promise<number>} Their bytes
 */
export const compressTextures = async (document, level) => {
  const textures = document.getRoot().listTextures();
  let bytes = 0;

  if (textures.length === 0) return bytes;

  document.createExtension(EXTTextureAVIF).setRequired(true);

  for (const texture of textures) {
    const { data, info } = await resized(texture, level);
    const isNormal = isNormalMap(texture);

    if (isNormal) flatten(data, info.channels);

    const { width, height, channels } = info;
    const image = await toAvif(
      sharp(data, { raw: { width, height, channels } }),
      level.textureQuality + (isNormal ? NORMAL_BONUS : 0),
      isColor(texture),
    );

    texture.setImage(image).setMimeType("image/avif").setURI("");
    bytes += image.length;
  }

  return bytes;
};
