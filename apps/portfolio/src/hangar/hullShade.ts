import { smoothstep, vec2 } from "three/tsl";
import type { Node } from "three/webgpu";
import { TUNNEL } from "./tunnelFire";

/** Behind this nothing of the jet stands before the fire. */
const BODY_ENDS_METERS = 6;
const FADES_METERS = 2.5;
/** From the jet's axis, how far aside its own body hides the tunnel's mouth. */
const HIDDEN_METERS = 0.9;
const SEEN_METERS = 2.4;

/**
 * How much of the tunnel's mouth a point of the jet sees past the jet itself:
 * less the nearer to its axis, and none on what faces it, as the wall of an
 * intake does.
 */
export const pastHull = (
  place: Node<"vec3">,
  facing: Node<"vec3">,
): Node<"float"> => {
  const aside = place.xy.sub(vec2(0, TUNNEL.heightMeters)).toVar();
  const apart = aside.length().max(0.01).toVar();
  const isOutside = smoothstep(
    -0.1,
    0.25,
    facing.xy
      .dot(aside)
      .div(apart)
      .add(smoothstep(2, SEEN_METERS, apart)),
  );
  const isAhead = smoothstep(
    BODY_ENDS_METERS - FADES_METERS,
    BODY_ENDS_METERS,
    place.z,
  ).oneMinus();

  return smoothstep(HIDDEN_METERS, SEEN_METERS, apart)
    .mul(isOutside)
    .oneMinus()
    .mul(isAhead)
    .oneMinus();
};
