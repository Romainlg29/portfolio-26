import { Fn } from "three/tsl";
import type { Node, NodeBuilder } from "three/webgpu";
import type { Lighting } from "./Lighting";
import { roomDirection } from "./roomDirection";
import { fireStrength } from "./tunnelFire";

/** How a material tells its environment where it looks: a gleam or a glow. */
type DirectionContext = {
  getUV: (node: Node, builder: NodeBuilder) => Node<"vec3">;
};

/** Light dimmer than this fades faster, so the skin stays dark round a gleam. */
const CONTRAST = 0.05;

/** What the jet keeps of the strips by day: enough to find its nose. */
const STRIPS_BY_DAY = 0.2;

/** Of the floor's light, what is lost straight down, where the jet shades it. */
const SHADE_UNDER = 0.9;

/** Of the strips' light, what an eye loses that has the reheat before it. */
const DAZZLED = 0.25;

/**
 * The light on the jet: the hangar's, held back for it to be a silhouette, a
 * dim glow from the walls, and what the floor sends up to its belly.
 */
export const lightTheJet = (lighting: Lighting): Node<"vec3"> => {
  const { shine, glow, bounce } = lighting.mood;
  const strips = lighting
    .shineFrom(undefined, undefined, STRIPS_BY_DAY)
    .mul(shine.mul(lighting.shareOfShine("jet")));

  return Fn((builder: NodeBuilder) => {
    const { getUV: readDirection } = builder.context as DirectionContext;
    const getUV = (node: Node): Node<"vec3"> =>
      roomDirection(readDirection(node, builder));
    const light = strips.context({ getUV }).toVar();
    // The share of what a point sees that is floor, and not ceiling
    const floorShare = readDirection(light, builder).y.oneMinus().mul(0.5);
    const seen = floorShare.mul(floorShare).toVar();
    const lit = seen.mul(SHADE_UNDER).oneMinus();

    return light
      .mul(light)
      .div(light.add(CONTRAST))
      .mul(fireStrength.min(1).mul(DAZZLED).oneMinus())
      .add(glow)
      .add(bounce.mul(seen).mul(lit));
  })();
};
