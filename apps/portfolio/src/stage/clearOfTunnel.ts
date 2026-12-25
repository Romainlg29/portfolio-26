import { length, vec2 } from "three/tsl";
import type { Node } from "three/webgpu";
import { TUNNEL } from "@/hangar/tunnelFire";

/** How far its rolled lip and what is bolted round it stand out of the frame. */
const LIP_METERS = 0.15;

/**
 * How far a place is from the exhaust tunnel's steel, in metres, less than 0
 * being in it: before the frame it is as far as the frame is, and through the
 * mouth as far as the liner.
 */
export const clearOfTunnel = (place: Node<"vec3">): Node<"float"> => {
  const { mouthMeters, heightMeters, radiusMeters } = TUNNEL;
  const before = place.z.oneMinus().add(mouthMeters - LIP_METERS - 1);
  const inside = length(place.xy.sub(vec2(0, heightMeters)))
    .oneMinus()
    .add(radiusMeters - 1);

  return before.max(inside);
};
