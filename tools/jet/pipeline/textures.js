// WebP at the level's size, at the best quality that fits the level's file

import { EXTTextureWebP } from "@gltf-transform/extensions";
import { listTextureSlots } from "@gltf-transform/functions";
import sharp from "sharp";

const QUALITIES = [92, 88, 84, 80, 75, 70, 64, 56, 48];
const SKIN = /airframe|atlas/i;
const EFFORT = 5;

sharp.concurrency(2);

const isSkin = (texture) => SKIN.test(texture.getName()) || SKIN.test(texture.getURI());

/** How much more is spent on what shows most when it is spoilt. */
const qualityFor = (texture, quality) => {
  const slots = listTextureSlots(texture);

  // Blocks in a normal map show in every reflection
  return slots.includes("normalTexture") ? Math.min(quality + 6, 95) : quality;
};

const resized = async (texture, level) => {
  const most = isSkin(texture) ? level.skinPixels : level.otherPixels;
  const image = sharp(texture.getImage(), { limitInputPixels: false });
  const { width, height, hasAlpha } = await image.metadata();
  const scale = Math.min(1, most / Math.max(width, height));
  const { data, info } = await image
    .resize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), {
      kernel: "lanczos3",
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { texture, data, info, hasAlpha };
};

const encoded = ({ texture, data, info }, quality) =>
  sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .webp({ quality: qualityFor(texture, quality), smartSubsample: true, effort: EFFORT })
    .toBuffer();

/**
 * Compress every texture.
 * @param {import("@gltf-transform/core").Document} document
 * @param {import("./levels.js").Level} level
 * @param {number} mostBytes What is left of the file for them
 * @returns {Promise<{ quality: number, bytes: number }>}
 */
export const compressTextures = async (document, level, mostBytes) => {
  const sources = [];

  for (const texture of document.getRoot().listTextures()) {
    sources.push(await resized(texture, level));
  }

  if (sources.length === 0) return { quality: 100, bytes: 0 };

  let best = { quality: 0, bytes: 0, images: [] };

  for (const quality of QUALITIES) {
    const images = [];

    for (const source of sources) images.push(await encoded(source, quality));

    best = { quality, images, bytes: images.reduce((sum, image) => sum + image.length, 0) };

    if (best.bytes <= mostBytes) break;
  }

  document.createExtension(EXTTextureWebP).setRequired(true);

  for (const [index, { texture }] of sources.entries()) {
    texture.setImage(best.images[index]).setMimeType("image/webp").setURI("");
  }

  return { quality: best.quality, bytes: best.bytes };
};
