import { dot, fract, vec2 } from "three/tsl";
import type { Node } from "three/webgpu";

/** A number from 0 to 1 for each cell of a grid, which looks like any. */
export const shareOf = (cell: Node<"vec2">, salt: number): Node<"float"> =>
  fract(
    dot(cell, vec2(12.9898 + salt * 3.17, 78.233 + salt * 1.37))
      .sin()
      .mul(43_758.5453),
  );
