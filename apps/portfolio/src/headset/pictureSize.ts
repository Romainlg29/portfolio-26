import type { Vector2 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { isWorn } from "./useHeadset";

/**
 * How large a picture as sharp as the window is. A headset's window holds one
 * for each eye beside the other.
 * @hot
 */
export const pictureSizeOf = (
  renderer: WebGPURenderer,
  into: Vector2,
): Vector2 => {
  renderer.getDrawingBufferSize(into);
  if (isWorn()) into.x /= 2;

  return into;
};
