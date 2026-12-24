// One file: from what Blender wrote to what the page loads

import { readFile, stat, writeFile } from "node:fs/promises";
import { Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, resample, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { dropUnread } from "./attributes.js";
import { countTriangles, fitTriangles } from "./fit.js";
import { joinStatic } from "./join.js";
import { shareRepeats } from "./repeats.js";
import { compressTextures } from "./textures.js";

/** Kept free of the budget, for the headers the textures' bytes do not count. */
const SLACK_BYTES = 4_000;

export const createIO = async () => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

  return new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
};

const cleaned = () => [
  // By name too: two screens with one look are still two screens
  dedup({ keepUniqueNames: true }),
  prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
];

/** The bytes of everything but the textures, once written. */
const geometryBytes = async (io, document) => {
  const written = await io.writeBinary(document);
  const textures = document
    .getRoot()
    .listTextures()
    .reduce((sum, texture) => sum + texture.getImage().byteLength, 0);

  return written.byteLength - textures;
};

/**
 * Optimize one file.
 * @param {string} from
 * @param {string} to
 * @param {import("./levels.js").Level} level
 * @param {number} index Which level it is; 0 for the stores
 */
export const optimize = async (from, to, level, index) => {
  const io = await createIO();
  const document = await io.read(from);
  const before = { bytes: (await stat(from)).size, triangles: countTriangles(document) };

  dropUnread(document);
  await document.transform(...cleaned(), weld());

  const mirrored = joinStatic(document, index);

  await document.transform(weld());

  const fitted = await fitTriangles(document, level.triangles);
  const repeats = shareRepeats(document);

  await document.transform(
    ...cleaned(),
    resample(),
    meshopt({
      encoder: MeshoptEncoder,
      level: "high",
      quantizationVolume: "mesh",
      quantizePosition: level.positionBits,
      quantizeNormal: level.normalBits,
      quantizeTexcoord: level.texcoordBits,
    }),
  );

  const room = level.bytes - (await geometryBytes(io, document)) - SLACK_BYTES;
  const textures = await compressTextures(document, level, Math.max(room, 0));

  await io.write(to, document);

  return {
    before,
    after: { bytes: (await stat(to)).size, triangles: countTriangles(document) },
    fitted,
    repeats,
    mirrored,
    textures,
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
