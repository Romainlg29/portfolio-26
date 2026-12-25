import { Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

export const NAMES = ["hangar", "desk", "cables"];

/** Reads and writes glTF with the compression the page decodes. */
export const createIO = async () => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

  return new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.ERROR))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
};
