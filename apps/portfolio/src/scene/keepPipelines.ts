import type { WebGPURenderer } from "three/webgpu";

/**
 * The part of three 0.187's renderer that knows every pipeline, and lets go of
 * them.
 */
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
export const keepPipelines = (renderer: WebGPURenderer): void => {
  const { _pipelines: pipelines } = renderer as unknown as {
    _pipelines: Pipelines;
  };

  pipelines._releasePipeline = keepForGood;
  pipelines._releaseProgram = keepForGood;
};
