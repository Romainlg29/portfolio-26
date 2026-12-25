import type { BufferGeometry } from "three";
import type { WebGPURenderer } from "three/webgpu";

/** What three 0.186 tells one draw's pipeline from another's by. */
type RenderObject = {
  geometry: BufferGeometry;
  getGeometryCacheKey: () => string;
};

type Backend = {
  isWebGPUBackend?: boolean;
  getRenderCacheKey: (renderObject: RenderObject) => string;
  /** How the points that a draw's shader reads are laid out, for the card */
  attributeUtils: {
    createShaderVertexBuffers: (renderObject: RenderObject) => unknown;
  };
};

/** The part of its renderer that knows every pipeline, and lets go of them. */
type Pipelines = {
  _releasePipeline: (pipeline: unknown) => void;
  _releaseProgram: (program: unknown) => void;
};

const keepForGood = (): void => {};

/**
 * Keeps every pipeline that was made. Three lets go of one with the last that
 * is drawn by it, a finer jet comes just after the coarser one has gone, and
 * all of its own were made again. There are some sixty of them, and no more.
 */
const keepPipelines = (renderer: WebGPURenderer): void => {
  const { _pipelines: pipelines } = renderer as unknown as {
    _pipelines: Pipelines;
  };

  pipelines._releasePipeline = keepForGood;
  pipelines._releaseProgram = keepForGood;
};

/**
 * Has what is drawn alike be drawn by one pipeline, made once.
 *
 * Tells pipelines apart by what of a geometry they read, and how it is kept.
 * Three goes by the names of all there is on it, read or not, and leaves out
 * whether a number is a byte or a short: so it makes one pipeline several
 * times over, or draws by one that reads the points wrongly.
 */
export const sharePipelines = (renderer: WebGPURenderer): void => {
  keepPipelines(renderer);

  const backend = renderer.backend as unknown as Backend;

  // WebGL lays the points out by the geometry, and its programs know of none
  if (backend.isWebGPUBackend !== true) return;

  const getKey = backend.getRenderCacheKey.bind(backend);

  backend.getRenderCacheKey = (renderObject) => {
    if (Object.keys(renderObject.geometry.morphAttributes).length > 0) {
      return getKey(renderObject);
    }

    const key = JSON.stringify(
      backend.attributeUtils.createShaderVertexBuffers(renderObject),
    );

    renderObject.getGeometryCacheKey = () => key;

    try {
      return getKey(renderObject);
    } finally {
      // The class's own, which three also knows its materials by
      delete (renderObject as Partial<RenderObject>).getGeometryCacheKey;
    }
  };
};
