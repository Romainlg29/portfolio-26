import type { WebGPURenderer } from "three/webgpu";
import { prepareBlur } from "@/hangar";
import { prepareMipmaps } from "./prepareMipmaps";

const preparations = new WeakMap<WebGPURenderer, Promise<void>>();

const prepare = async (renderer: WebGPURenderer): Promise<void> => {
  await Promise.all([prepareMipmaps(renderer), prepareBlur(renderer)]);
};

/**
 * Makes the pipelines three needs whatever is drawn, once for a renderer. It
 * is asked for with the renderer, while the files are still on their way.
 */
export const prepareRenderer = (renderer: WebGPURenderer): Promise<void> => {
  const known = preparations.get(renderer);

  if (known) return known;

  const preparation = prepare(renderer);

  preparations.set(renderer, preparation);

  return preparation;
};
