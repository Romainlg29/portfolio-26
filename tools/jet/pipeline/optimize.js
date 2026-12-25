// One file: from what Blender wrote to what the page loads

import { readFile, stat, writeFile } from "node:fs/promises";
import { Logger, NodeIO, VertexLayout } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, reorder, resample, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { pack, unpack } from "../../hangar/pipeline/pack/index.js";
import { dropFinish, dropShade, dropUnread } from "./attributes.js";
import { countTriangles, fitTriangles } from "./fit.js";
import { joinStatic } from "./join.js";
import { makeCockpitPlain } from "./plainCockpit.js";
import { shareRepeats } from "./repeats.js";
import { takeSkin } from "./skin.js";
import { compressTextures } from "./textures.js";

/** Reads what Blender wrote, or what the page has, and packs it for the page. */
export const createIO = async () => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

  const io = new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.ERROR))
    .setVertexLayout(VertexLayout.SEPARATE)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });

  return {
    read: async (file) => io.readBinary(unpack(await readFile(file))),
    /** @param {import("./levels.js").Level} level */
    write: async (file, document, { positionExponent, partExponent, texcoordExponent, normalBits, colorStep }) => {
      const precision = {
        positionExponent: (meters) =>
          Math.min(positionExponent, Math.ceil(Math.log2(meters)) - partExponent),
        texcoordExponents: { TEXCOORD_0: texcoordExponent },
        normalBits,
        colorStep,
      };

      await writeFile(file, pack(await io.writeBinary(document), { precision }));
    },
  };
};

const cleaned = () => [
  // By name too: two screens with one look are still two screens
  dedup({ keepUniqueNames: true }),
  prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
];

/**
 * Optimize one file.
 * @param {string} from
 * @param {string} to
 * @param {import("./levels.js").Level} level
 * @param {number} index Which level it is; 0 for the stores
 * @param {string} finest What Blender wrote of level 0, for a level with its skin
 */
export const optimize = async (from, to, level, index, finest) => {
  const io = await createIO();
  const document = await io.read(from);
  const before = { bytes: (await stat(from)).size, triangles: countTriangles(document) };

  const skin = level.skinTriangles
    ? await takeSkin(document, await io.read(finest), level.skinTriangles)
    : null;

  if (level.hasPlainCockpit) makeCockpitPlain(document);
  if (level.isPlan) dropFinish(document);
  dropUnread(document);
  await document.transform(...cleaned(), weld());

  const mirrored = joinStatic(document, index);

  await document.transform(weld());

  const fitted = await fitTriangles(document, level.triangles);
  const repeats = shareRepeats(document);

  if (level.isPlan) dropShade(document);

  await document.transform(...cleaned(), weld(), resample(), reorder({ encoder: MeshoptEncoder, target: "size" }));

  const textureBytes = await compressTextures(document, level);

  await io.write(to, document, level);

  return {
    before,
    after: { bytes: (await stat(to)).size, triangles: countTriangles(document) },
    skin,
    fitted,
    repeats,
    mirrored,
    textureBytes,
  };
};

/** The exporter's own report beside a file, empty when there is none. */
export const readReport = async (from) => {
  try {
    return JSON.parse(await readFile(from.replace(/\.glb$/, ".json"), "utf8"));
  } catch {
    return { problems: [] };
  }
};

export const writeReport = (to, report) =>
  writeFile(to, `${JSON.stringify(report, null, 2)}\n`);
