import type { WebGPURenderer } from "three/webgpu";

type BufferNode = { id: number; name?: string };

/** What three 0.186 builds a shader with. */
type NodeBuilder = {
  getUniformFromNode: (
    node: BufferNode,
    type: string,
    stage?: string,
    name?: string | null,
  ) => { name: string };
  globalCache: unknown;
  getDataFromNode: (
    node: BufferNode,
    stage: string | undefined,
    cache: unknown,
  ) => { uniformGPU?: { name: string } };
  /** WebGL's: the declarations of a stage, once all of it is known */
  getUniforms: (stage: string) => string;
};

type Backend = {
  isWebGPUBackend?: boolean;
  createNodeBuilder: (...from: unknown[]) => NodeBuilder;
};

/** Counts a shader's buffers as they are met. */
class BufferOrder {
  protected readonly _places = new Map<BufferNode, number>();

  placeOf(node: BufferNode): number {
    const known = this._places.get(node) ?? this._places.size;

    this._places.set(node, known);

    return known;
  }

  get entries(): Iterable<[BufferNode, number]> {
    return this._places;
  }
}

const blockName = (place: number): string => `NodeBuffer_${place}`;

/** WebGPU's takes the name it is given. */
const nameByOrder = (builder: NodeBuilder): void => {
  const getUniform = builder.getUniformFromNode.bind(builder);
  const order = new BufferOrder();

  builder.getUniformFromNode = (node, type, stage, name = null) =>
    getUniform(
      node,
      type,
      stage,
      type === "buffer" && name === null
        ? blockName(order.placeOf(node))
        : name,
    );
};

/**
 * WebGL's names a buffer itself, in three places: the shader's own word for it,
 * the block it is in, and what the program is asked for that block by. The
 * block's is kept on the node, which another shader may have named since: it is
 * said again as the declarations are written.
 */
const renameByOrder = (builder: NodeBuilder): void => {
  const getUniform = builder.getUniformFromNode.bind(builder);
  const getUniforms = builder.getUniforms.bind(builder);
  const order = new BufferOrder();

  builder.getUniformFromNode = (node, type, stage, name) => {
    const uniform = getUniform(node, type, stage, name);

    if (type !== "buffer") return uniform;

    const place = order.placeOf(node);
    const { uniformGPU } = builder.getDataFromNode(
      node,
      stage,
      builder.globalCache,
    );

    uniform.name = `buffer${place}`;
    if (uniformGPU) uniformGPU.name = blockName(place);

    return uniform;
  };
  builder.getUniforms = (stage) => {
    for (const [node, place] of order.entries) node.name = blockName(place);

    return getUniforms(stage);
  };
};

/**
 * Names a shader's buffers by their order in it. Three names them by a count
 * it keeps for the whole page, so two instanced or skinned meshes of one
 * material never have the same shader, nor share its pipeline.
 */
export const shareBufferNames = (renderer: WebGPURenderer): void => {
  const backend = renderer.backend as unknown as Backend;
  const create = backend.createNodeBuilder.bind(backend);
  const rename = backend.isWebGPUBackend === true ? nameByOrder : renameByOrder;

  backend.createNodeBuilder = (...from) => {
    const builder = create(...from);

    rename(builder);

    return builder;
  };
};
