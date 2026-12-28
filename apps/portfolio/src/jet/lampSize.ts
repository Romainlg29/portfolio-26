import { type RenderTarget, Vector2 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { pictureSizeOf } from "@/headset/pictureSize";

/**
 * How many rows the lamps are drawn in, at most. The smallest thing in them is
 * a lamp's disc, a fifth of a degree or three of these, and all the rest is
 * soft: a large screen's rows would cost seven times as much, and show no more.
 */
const MOST_ROWS = 540;

const canvas = new Vector2();

/**
 * Gives a target the size the lamps are drawn at, whatever the window's.
 * @returns Whether it had another
 * @hot
 */
export const sizeForLamps = (
  renderer: WebGPURenderer,
  target: RenderTarget,
): boolean => {
  pictureSizeOf(renderer, canvas);

  const height = Math.max(1, Math.min(canvas.y, MOST_ROWS));
  const width = Math.max(1, Math.round((canvas.x * height) / canvas.y));

  if (width === target.width && height === target.height) return false;

  target.setSize(width, height);

  return true;
};
