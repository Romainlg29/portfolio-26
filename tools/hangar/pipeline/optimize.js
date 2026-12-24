// From what Blender wrote to what the page loads
// node pipeline/optimize.js --in <dir> --out <dir>

import { stat } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { EXTMeshoptCompression, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, prune, quantize, reorder, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { createIO, NAMES } from "./io.js";

const WEBP = { quality: 82, effort: 6, smartSubsample: true };

/** Blocks in a normal map show in every reflection. */
const NORMAL_QUALITY = 95;

/** The visitor is close to the desk alone. */
const MOST_PIXELS = { hangar: 1024, desk: 1024, cables: 512 };
const MOST_PALETTE_PIXELS = { hangar: 512, desk: 1024, cables: 512 };

/** They only glow: nothing reads their texture coordinates. */
const GLOWS = /^(Strip_Light|Daylight|Work_Lamp|Overhead_Light|Indicator|Desk_Light|Key_Glow)$/;

sharp.concurrency(2);

const primitivesOf = (document) =>
  document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());

const dropUnread = (document) => {
  for (const primitive of primitivesOf(document)) {
    if (!GLOWS.test(primitive.getMaterial()?.getName() ?? "")) continue;

    primitive.setAttribute("TEXCOORD_0", null).setAttribute("TEXCOORD_1", null);
  }
};

const compressTextures = async (document, name) => {
  document.createExtension(EXTTextureWebP).setRequired(true);

  for (const texture of document.getRoot().listTextures()) {
    const most = (texture.getName().includes("palette") ? MOST_PALETTE_PIXELS : MOST_PIXELS)[name];
    const image = await sharp(texture.getImage())
      .resize(most, most, { fit: "inside", withoutEnlargement: true })
      .webp(texture.getName().includes("normal") ? { ...WEBP, quality: NORMAL_QUALITY } : WEBP)
      .toBuffer();

    texture.setImage(image).setMimeType("image/webp").setURI("");
  }
};

const optimize = async (io, name, from, to) => {
  const document = await io.read(from);

  dropUnread(document);
  await document.transform(
    // By name too: two screens with one look are still two screens
    dedup({ keepUniqueNames: true }),
    prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
    weld(),
    reorder({ encoder: MeshoptEncoder, target: "size" }),
    // Positions stay as they are: quantizing them would move every node, and the
    // keys, the buttons and the guard turn and travel about theirs
    quantize({ pattern: /^(NORMAL|TEXCOORD_\d)$/, quantizeNormal: 10, quantizeTexcoord: 14 }),
  );
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await compressTextures(document, name);
  await io.write(to, document);

  return (await stat(to)).size;
};

const { values } = parseArgs({ options: { in: { type: "string" }, out: { type: "string" } } });

const io = await createIO();

for (const name of NAMES) {
  const file = `${name}.glb`;
  const bytes = await optimize(io, name, path.join(values.in, file), path.join(values.out, file));

  console.log(`${file}: ${(bytes / 1e3).toFixed(0)} kB`);
}
