import type { RenderTarget } from "three";
import type { WebGPURenderer } from "three/webgpu";

/** The part of three 0.187's renderer that has the picture before the screen. */
type Internals = { _getFrameBufferTarget: () => RenderTarget | null };

/**
 * Says that a renderer's four samples a pixel, and their depths, are of no use
 * once they are smoothed into one. A phone's graphics chip can then keep them to
 * itself, and they take no memory: 64 MB of it, on a screen of 1700 pixels. Only
 * for a renderer that draws its scene at once, and whose depth nothing reads.
 *
 * Safari is left out, see `avoidTransients`.
 *
 * Three takes this for a target of one's own, and not for the renderer's.
 */
export const keepSamplesInChip = (renderer: WebGPURenderer): void => {
  const internals = renderer as unknown as Internals;
  const find = internals._getFrameBufferTarget.bind(renderer);

  internals._getFrameBufferTarget = () => {
    const target = find();

    if (target) {
      target.storeMultisampledColorBuffer = false;
      target.storeMultisampledDepthBuffer = false;
    }

    return target;
  };
};
