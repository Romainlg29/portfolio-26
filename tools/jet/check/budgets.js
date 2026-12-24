// What a level costs, against pipeline/levels.js

import { getBounds } from "@gltf-transform/functions";
import sharp from "sharp";
import { isShown } from "./model.js";

const MIPMAPS = 4 / 3;
const BYTES_A_TEXEL = 4;

const countShown = (model) => {
  let drawCalls = 0;
  let triangles = 0;

  model.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;

    const { index, attributes } = mesh.geometry;

    triangles += (index?.count ?? attributes.position.count) / 3;
    if (isShown(mesh)) drawCalls++;
  });

  return { drawCalls, triangles };
};

const readTextures = async (document) => {
  const read = [];

  for (const texture of document.getRoot().listTextures()) {
    const { width, height } = await sharp(texture.getImage()).metadata();

    read.push({ name: texture.getName(), width, height, bytes: width * height * BYTES_A_TEXEL * MIPMAPS });
  }

  return read;
};

const over = (what, value, most, show = (number) => number.toLocaleString("en")) =>
  value > most ? [`${what}: ${show(value)}, over ${show(most)}`] : [];

/**
 * @param {import("./model.js").Model} model
 * @param {import("@gltf-transform/core").Document} document
 * @param {import("../pipeline/levels.js").Level} level
 */
export const checkBudgets = async (model, document, level) => {
  const { drawCalls, triangles } = countShown(model);
  const textures = await readTextures(document);
  const textureMegabytes = textures.reduce((sum, { bytes }) => sum + bytes, 0) / 1e6;
  const megabytes = (value) => `${value.toFixed(1)} MB`;

  return {
    problems: [
      ...over("triangles", triangles, level.triangles),
      ...over("draw calls", drawCalls, level.drawCalls),
      ...over("texture memory", textureMegabytes, level.textureMegabytes, megabytes),
      ...over("file", model.bytes / 1e6, level.bytes / 1e6, (value) => `${value.toFixed(3)} MB`),
      ...textures
        .filter(({ width, height }) => Math.max(width, height) > level.skinPixels)
        .map(({ name, width, height }) => `texture ${name} is ${width} by ${height}`),
    ],
    triangles,
    drawCalls,
    textureMegabytes,
    bounds: getBounds(document.getRoot().listScenes()[0]),
    summary: "",
  };
};
