import { float, smoothstep, vec2 } from "three/tsl";
import { FLAME } from "./flameLines";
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

/** A nozzle's lip and its sleeve, which stand between the skin and the fire. */
const NOZZLE_RADIUS_METERS = 0.47;
/** Over this much, before its exit and behind it, its shade comes in. */
const LIP_METERS = 0.5;
/** Below the wing the hull goes on past them, that much farther and wider. */
const KEEL_METERS = 0.8;
const KEEL_ASIDE_METERS = 0.38;

/**
 * How far past a point, along the jet, it first sees the flame it is nearer to:
 * a ray from it has to clear the nozzle's lip, so the shade grows longer the
 * closer to the nozzle's side it starts. Behind the exit it sees all of it.
 * @param apart From the flame's axis, in metres
 * @param facingUp Of the surface
 */
export const pastNozzle = (
  place: Node<"vec3">,
  apart: Node<"float">,
  facingUp: Node<"float">,
): Node<"float"> => {
  const facingDown = facingUp.negate().max(0).toVar();
  const ahead = float(FLAME.exitMeters)
    .sub(place.z)
    .add(facingDown.mul(KEEL_METERS))
    .toVar();
  const clear = apart
    .sub(NOZZLE_RADIUS_METERS)
    .sub(facingDown.mul(KEEL_ASIDE_METERS))
    .max(0.02);
  // The lip is round, and a shade that began at once would be a crease
  const part = ahead.add(LIP_METERS).max(0);
  const shaded = ahead
    .greaterThan(LIP_METERS)
    .select(ahead, part.mul(part).div(4 * LIP_METERS));

  return ahead.add(shaded.mul(apart.div(clear).sub(1)));
};
