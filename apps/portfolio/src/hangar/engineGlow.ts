import { Vector3 } from "three";
import {
  dot,
  Fn,
  If,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";

/** Where the jet's exhausts end, and how high and far aside they are. */
const EXIT_METERS = 7.21;
const HEIGHT_METERS = 0.05;
const ASIDE_METERS = 0.75;
/** The hot gas inside a nozzle, which its petals see. */
const INSIDE_METERS = 0.75;
/** Nearer than this the light is as at this: a flame is no thread. */
const FLAME_RADIUS_SQUARED = 0.1;
/** Of the light on the room, what the jet takes: it is close, and would burn out. */
const NEAR_SHARE = 0.22;
/** The jet hides its flames from what is ahead of it: slopes from its axis. */
const HIDDEN_SLOPE = 0.1;
const SEEN_SLOPE = 0.42;
/** Of their light, what the walls behind send back through the room. */
const BOUNCE = 0.006;
/** And what of that the jet takes, on what faces those walls. */
const NEAR_BOUNCE = 0.3;
const ROOM_FRONT_METERS = -22;
const ROOM_BACK_METERS = 20;

/** Both flames' light, in a line behind the jet: its colour and strength. */
const light = uniform(new Vector3());
const lengthMeters = uniform(1);

/**
 * Sets the light of the engines' flames. All black, it costs nothing.
 * @param metersLong How far behind the nozzles they shine
 * @hot
 */
export const shineEngines = (
  red: number,
  green: number,
  blue: number,
  metersLong: number,
): void => {
  light.value.set(red, green, blue);
  lengthMeters.value = metersLong;
};

/** The part of a line of light past a point that reaches across, and along. */
const beyond = (ahead: Node<"float">, apartSquared: Node<"float">) =>
  ahead.mul(ahead).add(apartSquared).inverseSqrt();

/**
 * What the flames light, each a line of light behind its nozzle, worked out
 * whole and with no shadow: a surface facing them takes what a real line gives.
 * @param facing Which way the surface faces, in the scene
 * @param isNear Whether it is the jet: it tells one flame from the other, and
 * sees into the nozzles
 */
export const engineGlow = (
  facing: Node<"vec3">,
  isNear = false,
): Node<"vec3"> =>
  Fn(() => {
    const lit = vec3(0).toVar();

    // Read before the branch, where it is still the same for all
    const { x, y, z } = facing.toVar();
    const place = positionWorld.toVar();

    If(light.x.greaterThan(0), () => {
      const aside = isNear ? place.x.abs().sub(ASIDE_METERS) : place.x;
      const turned = isNear ? x.mul(place.x.sign()) : x;
      const up = place.y.sub(HEIGHT_METERS);
      const apart = aside
        .mul(aside)
        .add(up.mul(up))
        .add(FLAME_RADIUS_SQUARED)
        .toVar();
      const from = place.z
        .negate()
        .add(EXIT_METERS - (isNear ? INSIDE_METERS : 0))
        .toVar();
      const to = place.z.negate().add(EXIT_METERS).add(lengthMeters).toVar();
      const near = beyond(from, apart).toVar();
      const far = beyond(to, apart).toVar();
      const across = to.mul(far).sub(from.mul(near)).div(apart);
      const toFlame = turned.mul(aside).add(y.mul(up)).negate();
      const direct = toFlame
        .mul(across)
        .add(z.mul(near.sub(far)))
        .max(0);
      const slope = apart.sqrt().div(from.add(1).max(0.01));
      const seen = from
        .lessThan(-1)
        .select(1, smoothstep(HIDDEN_SLOPE, SEEN_SLOPE, slope));
      const bounce = smoothstep(ROOM_FRONT_METERS, ROOM_BACK_METERS, place.z)
        .mul(isNear ? z.max(0).pow(2).mul(NEAR_BOUNCE) : z.mul(0.5).add(0.5))
        .mul(lengthMeters)
        .mul(BOUNCE);

      lit.assign(
        light.mul(
          direct
            .mul(seen)
            .mul(isNear ? NEAR_SHARE : 1)
            .add(bounce),
        ),
      );
    });

    return lit;
  })();

/** The side of a surface the eye sees, for one that says not which it is. */
export const seenSide = (
  slope: Node<"vec3">,
  toEye: Node<"vec3">,
): Node<"vec3"> => slope.mul(dot(slope, toEye).sign());
