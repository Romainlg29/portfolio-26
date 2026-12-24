import type { Color } from "three";
import { vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

/** A colour as a node, in the linear light the shaders work in. */
export const linearColor = ({
  r: red,
  g: green,
  b: blue,
}: Color): Node<"vec3"> => vec3(red, green, blue);
