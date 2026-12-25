// From what Blender wrote, or an earlier run of this, to what the page loads
// node pipeline/optimize.js --in <dir> --out <dir> [--only hangar]…

import { stat } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { EXTMeshoptCompression, EXTTextureAVIF, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, prune, reorder, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { createIO, NAMES } from "./io.js";
import { toAvif } from "./pack/textures.js";

const AVIF = "image/avif";

/** The errors are measured against Blender's own images: WebP's were larger. */
const QUALITY = 52;
/** Blocks in a normal map show in every reflection. */
const NORMAL_QUALITY = 65;

/** The visitor is close to the desk alone. */
const MOST_PIXELS = { hangar: 1024, desk: 1024, cables: 512 };
const MOST_PALETTE_PIXELS = { hangar: 512, desk: 1024, cables: 512 };

/**
 * The steps everything is told in, as powers of two: half a millimetre out in
 * the hall at most, 0.06 on the desk. A lightmap is read an eighth of a texel
 * out at most.
 */
const PRECISIONS = {
  hangar: { position: -10, palette: -11, lightmap: -12, normalBits: 8 },
  desk: { position: -13, palette: -12, lightmap: -12, normalBits: 10 },
  cables: { position: -11, palette: -11, lightmap: -12, normalBits: 8 },
};

/** They only glow: nothing reads their texture coordinates. */
const GLOWS = /^(Strip_Light|Daylight|Work_Lamp|Overhead_Light|Indicator|Tunnel_Lamp|Desk_Light|Key_Glow)$/;
/** Nor which way these face: `dropNormals` in the page's `bakedModel.ts`. */
const NO_NORMALS = /^(Hangar_Palette|Haze_\w+)$/;
/** The page works the floor's waves out. */
const NO_NORMAL_MAP = /^Floor$/;

sharp.concurrency(2);

const primitivesOf = (document) =>
  document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());

const dropUnread = (document) => {
  for (const primitive of primitivesOf(document)) {
    const name = primitive.getMaterial()?.getName() ?? "";
    const isGlow = GLOWS.test(name);

    if (isGlow) primitive.setAttribute("TEXCOORD_0", null).setAttribute("TEXCOORD_1", null);
    if (isGlow || NO_NORMALS.test(name)) primitive.setAttribute("NORMAL", null);
  }
  for (const material of document.getRoot().listMaterials()) {
    if (NO_NORMAL_MAP.test(material.getName())) material.setNormalTexture(null);
  }
};

const compressTextures = async (document, name) => {
  for (const texture of document.getRoot().listTextures()) {
    // Made by an earlier run: a second one would only spoil it
    if (texture.getMimeType() === AVIF) continue;

    const most = (texture.getName().includes("palette") ? MOST_PALETTE_PIXELS : MOST_PIXELS)[name];
    const image = sharp(texture.getImage()).resize(most, most, { fit: "inside", withoutEnlargement: true });
    const isNormal = texture.getName().includes("normal");
    const isColor = /color|legends/.test(texture.getName());

    texture
      .setImage(await toAvif(image, isNormal ? NORMAL_QUALITY : QUALITY, isColor))
      .setMimeType(AVIF)
      .setURI("");
  }
};

/** What was compressed before is not any more, and what is said so. */
const setExtensions = (document) => {
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension instanceof EXTMeshoptCompression || extension instanceof EXTTextureWebP) extension.dispose();
  }

  document.createExtension(EXTTextureAVIF).setRequired(true);
};

const precisionOf = (name) => {
  const { position, palette, lightmap, normalBits } = PRECISIONS[name];

  return {
    positionExponent: () => position,
    texcoordExponents: { TEXCOORD_0: palette, TEXCOORD_1: lightmap },
    normalBits,
  };
};

const optimize = async (io, name, from, to) => {
  const document = await io.read(from);

  dropUnread(document);
  await compressTextures(document, name);
  setExtensions(document);
  await document.transform(
    // By name too: two screens with one look are still two screens
    dedup({ keepUniqueNames: true }),
    prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
    weld(),
    reorder({ encoder: MeshoptEncoder, target: "size" }),
  );
  await io.write(to, document, precisionOf(name));

  return (await stat(to)).size;
};

const { values } = parseArgs({
  options: {
    in: { type: "string" },
    out: { type: "string" },
    only: { type: "string", multiple: true, default: NAMES },
  },
});

const io = await createIO();

for (const name of values.only) {
  const file = `${name}.glb`;
  const bytes = await optimize(io, name, path.join(values.in, file), path.join(values.out, file));

  console.log(`${file}: ${(bytes / 1e3).toFixed(0)} kB`);
}
