import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { readLighting, readStations } from "./hangarFiles.ts";

const MODULE = "virtual:assets";
const RESOLVED = `\0${MODULE}`;
const FILES = ["models/*.glb", "textures/{hangar,jet}/*.{webp,exr}"];

/** Where a file of `public/` is fetched from, and how large it is. */
export const describeAsset = (folder: string, path: string) => {
  const bytes = readFileSync(join(folder, path));
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 8);

  return { url: `/${path}?v=${version}`, bytes: bytes.length };
};

/**
 * Tells the client which models and textures are in `public/`, how large each
 * is and which version, so a file that has not been made yet gets a stand-in
 * and one that changes is fetched again.
 */
export const assets = (): Plugin => {
  let folder = "";

  const load = (): string => {
    const files = globSync(FILES, { cwd: folder }).toSorted();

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
