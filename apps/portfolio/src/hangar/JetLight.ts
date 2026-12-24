import { Fn } from "three/tsl";
import type { Node, NodeBuilder } from "three/webgpu";
import type { Lighting } from "./Lighting";
import { roomDirection } from "./roomDirection";

/** How a material tells its environment where it looks: a gleam or a glow. */
type DirectionContext = {
  getUV: (node: Node, builder: NodeBuilder) => Node<"vec3">;
};

/** Light dimmer than this fades faster, so the skin stays dark round a gleam. */
const CONTRAST = 0.05;

/**
 * The light on the jet: the hangar's, held back for it to be a silhouette, a
 * dim glow from the walls, and what the floor sends up to its belly.
 */
export const lightTheJet = (lighting: Lighting): Node<"vec3"> => {
  const { shine, glow, bounce } = lighting.mood;
  const strips = lighting
    .shineFrom()
    .mul(shine.mul(lighting.shareOfShine("jet")));

  return Fn((builder: NodeBuilder) => {
    const { getUV: readDirection } = builder.context as DirectionContext;
    const getUV = (node: Node): Node<"vec3"> =>
      roomDirection(readDirection(node, builder));
    const light = strips.context({ getUV }).toVar();
    // The share of what a point sees that is floor, and not ceiling
    const floorShare = readDirection(light, builder).y.oneMinus().mul(0.5);

    return light
      .mul(light)
      .div(light.add(CONTRAST))
      .add(glow)
      .add(bounce.mul(floorShare).mul(floorShare));
  })();
};
