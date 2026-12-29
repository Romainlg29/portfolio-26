import type { WebGPURenderer } from "three/webgpu";
import type { Saving } from "./Savings";

/** What the picture's edges are drawn with at first: 1 is a headset's most. */
const LEAST = 0.33;
const MORE = 0.67;

/**
 * Has the picture's edges be drawn a little coarser, and gives what makes them
 * more so: that blurs what is read there.
 */
export const blurEdges = ({
  xr,
}: WebGPURenderer): readonly [more: Saving, most: Saving] => {
  xr.setFoveation(LEAST);

  return [
    (isSaved) => xr.setFoveation(isSaved ? MORE : LEAST),
    (isSaved) => xr.setFoveation(isSaved ? 1 : MORE),
  ];
};
