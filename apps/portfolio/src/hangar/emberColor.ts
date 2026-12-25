import { vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

/** Of its red, how much less than no blue a deep orange is given. */
const BEYOND_ORANGE = 0.09;

/**
 * The colour of steel and gas by how much light they give, as a black body has
 * it: deep red at a tenth, orange at one, and yellow-white only past five.
 *
 * AgX greys what is bright, and makes a plain orange peach. A little less than
 * no blue is a red no screen has, which it greys into one that they do: at an
 * energy of one 217, 118 and 13, and not 79. Three takes that for a mistake
 * in a `colorNode`, so give it to a `fragmentNode`.
 * @param energy Its red, in the scene's light
 */
export const emberColor = (energy: Node<"float">): Node<"vec3"> =>
  vec3(
    1,
    energy.mul(0.045).add(0.05),
    energy.mul(0.018).sub(BEYOND_ORANGE),
  ).mul(energy);

/** The same for a light that is there already: what is orange in it, deeper. */
export const deepenOrange = (light: Node<"vec3">): Node<"vec3"> =>
  light.sub(vec3(0, 0, light.x.sub(light.z.mul(4)).max(0).mul(BEYOND_ORANGE)));
