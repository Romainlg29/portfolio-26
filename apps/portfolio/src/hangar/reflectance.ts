import type { Node } from "three/webgpu";
import { vec4 } from "three/tsl";

/**
 * How much a surface sends back at an angle and a roughness: Karis's fit of
 * the split sum's table, made for phones.
 */
export const reflectanceOf = (
  facing: Node<"float">,
  base: Node<"vec3">,
  roughness: Node<"float">,
): Node<"vec3"> => {
  const fit = roughness
    .mul(vec4(-1, -0.0275, -0.572, 0.022))
    .add(vec4(1, 0.0425, 1.04, -0.04));
  const grazing = fit.x
    .mul(fit.x)
    .min(facing.mul(-9.28).exp2())
    .mul(fit.x)
    .add(fit.y);

  return base
    .mul(grazing.mul(-1.04).add(fit.z))
    .add(grazing.mul(1.04).add(fit.w));
};
