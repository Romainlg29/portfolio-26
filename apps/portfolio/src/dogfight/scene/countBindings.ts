import type { WebGPURenderer } from "three/webgpu";

/** The part of three 0.187's renderer that counts who reads each buffer. */
type Bindings = {
  has: (renderObject: object) => boolean;
  deleteForRender: (renderObject: object) => void;
};

/**
 * Has three count only what it has counted before. A frame drawn while the
 * shaders are still made may replace what waits for its own, and three takes
 * that off the count of a buffer it was never on. The buffer then goes, with
 * others of the same frame drawn from it: WebGPU refuses all of that frame.
 */
export const countBindings = (renderer: WebGPURenderer): void => {
  const { _bindings: bindings } = renderer as unknown as {
    _bindings: Bindings;
  };
  const deleteForRender = bindings.deleteForRender.bind(bindings);

  bindings.deleteForRender = (renderObject) => {
    if (bindings.has(renderObject)) deleteForRender(renderObject);
  };
};
