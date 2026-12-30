import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import type { Plugin } from "vite";
import { filesIn } from "./filesIn.ts";
import { readLighting, readStations } from "./hangarFiles.ts";

const MODULE = "virtual:assets";
const RESOLVED = `\0${MODULE}`;
const FILES = [
  "models/*.glb",
  "models/*.shape",
  "textures/hangar/*.avif",
  "textures/jet/*.avif",
  "tiles/ground/tileset.json",
  "tiles/buildings/index.json",
];

/** Near enough to what the server sends, and quick. */
const BROTLI = { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } };

/** Where a file of `public/` is fetched from. */
export const addressOf = (path: string, bytes: Uint8Array): string =>
  `/${path}?v=${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}`;

/**
 * Where a file of `public/` is fetched from, how large it is, and how much of
 * that is on the way: a model's points shrink to a tenth.
 */
const describeAsset = (folder: string, path: string) => {
  const bytes = readFileSync(join(folder, path));
  const sent = path.endsWith(".glb")
    ? brotliCompressSync(bytes, BROTLI)
    : bytes;

  return {
    url: addressOf(path, bytes),
    bytes: bytes.length,
    sentBytes: sent.length,
  };
};

/**
 * Tells the client which models and textures are in `public/`, how large each
 * is and which version, so a file that has not been made yet gets a stand-in
 * and one that changes is fetched again.
 */
export const assets = (): Plugin => {
  let folder = "";

  const load = (): string => {
    const files = filesIn(folder, FILES);

    return [
      `export const files = new Map(${JSON.stringify(files.map((path) => [`/${path}`, describeAsset(folder, path)]))});`,
      `export const stations = ${JSON.stringify(readStations(folder))};`,
      `export const lighting = ${JSON.stringify(readLighting(folder))};`,
    ].join("\n");
  };

  return {
    name: "portfolio:assets",
    configResolved: (config) => {
      folder = config.publicDir;
    },
    resolveId: (id) => (id === MODULE ? RESOLVED : undefined),
    load: (id) => (id === RESOLVED ? load() : undefined),
  };
};
