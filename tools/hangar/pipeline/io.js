import { readFile, writeFile } from "node:fs/promises";
import { Logger, NodeIO, VertexLayout } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { pack, unpack } from "./pack/index.js";

export const NAMES = ["hangar", "desk", "cables"];

/** Reads glTF, as Blender wrote it or as the page has it, and packs it. */
export const createIO = async () => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

  const io = new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.ERROR))
    .setVertexLayout(VertexLayout.SEPARATE)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });

  return {
    read: async (file) => io.readBinary(unpack(await readFile(file))),
    /** @param {import("./pack/index.js").Precision} precision */
    write: async (file, document, precision) =>
      writeFile(file, pack(await io.writeBinary(document), { precision })),
  };
};
