import type { WebGPURenderer } from "three/webgpu";

type UniformNode = { id: number };

/** What three 0.186 builds a shader with. */
type NodeBuilder = {
  getUniformFromNode: (
    node: UniformNode,
    type: string,
    stage?: string,
    name?: string | null,
  ) => unknown;
};

type Backend = {
  isWebGPUBackend?: boolean;
  createNodeBuilder: (...from: unknown[]) => NodeBuilder;
};

/**
 * Names a shader's buffers by their order in it. Three names them by a count
 * it keeps for the whole page, so two instanced or skinned meshes of one
 * material never have the same shader, nor share its pipeline.
 */
export const shareBufferNames = (renderer: WebGPURenderer): void => {
  const backend = renderer.backend as unknown as Backend;

  // WebGL finds a buffer by the name it knows it by
  if (backend.isWebGPUBackend !== true) return;

  const create = backend.createNodeBuilder.bind(backend);

  backend.createNodeBuilder = (...from) => {
    const builder = create(...from);
    const getUniform = builder.getUniformFromNode.bind(builder);
    const names = new Map<UniformNode, string>();

    builder.getUniformFromNode = (node, type, stage, name = null) => {
      if (type !== "buffer" || name !== null) {
        return getUniform(node, type, stage, name);
      }
      if (!names.has(node)) names.set(node, `NodeBuffer_${names.size}`);

      return getUniform(node, type, stage, names.get(node));
    };

    return builder;
  };
};
