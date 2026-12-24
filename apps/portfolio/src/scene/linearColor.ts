import { type Color, Vector3 } from "three";
import { uniform } from "three/tsl";
import type { Node } from "three/webgpu";

/**
 * A colour as a node, in the linear light the shaders work in. It is a uniform
 * and not written in the shader: materials that differ by it alone are then
 * one shader, compiled once.
 * @param gain What its light is multiplied by
 */
export const linearColor = (
  { r: red, g: green, b: blue }: Color,
  gain = 1,
): Node<"vec3"> => uniform(new Vector3(red, green, blue).multiplyScalar(gain));
