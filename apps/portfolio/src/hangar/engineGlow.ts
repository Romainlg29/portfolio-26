import { Vector3 } from "three";
import {
  dot,
  float,
  Fn,
  If,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { FLAME, flameUniforms } from "./flameLines";
import { pastHull } from "./hullShade";
import { fireStrength, TUNNEL } from "./tunnelFire";

const {
  exitMeters: EXIT_METERS,
  heightMeters: HEIGHT_METERS,
  asideMeters: ASIDE_METERS,
} = FLAME;
/** The hot gas inside a nozzle, which its petals see. */
const INSIDE_METERS = 0.75;
/** Nearer than this the light is as at this: a flame is no thread. */
const FLAME_RADIUS_SQUARED = 0.1;
/**
 * The jet is close to them. Its light is bent off before this, for the petals
 * not to burn out, and is as it falls where there is little of it: one share
 * for all left the wings and the tails with a tenth of what they see.
 */
const NEAR_LIMIT = 9;
/** What an eye that is used to the fire makes of it, on a paint so dark. */
const NEAR_GAIN = 8;
/** Less than no blue, for a grey paint not to make its orange a tan. */
const NEAR_COLOR = vec3(1, 0.68, -0.8);
/** A thick flame still lights a skin that a line would only graze, in metres. */
const NEAR_THICKNESS = 0.45;
/** Of the fire's light, what the floor it lights sends up to the jet's belly. */
const FLOOR_BOUNCE = 0.3;
/** How far from the middle of that a half of it is left. */
const FLOOR_REACH_SQUARED = 9;
/** The jet hides its flames from what is ahead of it: slopes from its axis. */
const HIDDEN_SLOPE = 0.1;
const SEEN_SLOPE = 0.3;
/** Of their light, what the walls behind send back through the room. */
const BOUNCE = 0.006;
/** And what of that the jet takes, on what faces those walls. */
const NEAR_BOUNCE = 0.3;
const ROOM_FRONT_METERS = -22;
const ROOM_BACK_METERS = 20;
/** Past this a flame is in the exhaust tunnel, and lights nothing outside. */
const LONGEST_METERS = TUNNEL.mouthMeters - EXIT_METERS - 0.2;
/** What the tunnel's mouth throws back at the jet, and at the floor before it. */
const MOUTH_COLOR = vec3(1, 0.27, 0.02);
const MOUTH_STRENGTH = 30;
/** As wide as the mouth is: nearer than this it is no point. */
const MOUTH_SPREAD_SQUARED = 3.2;
/** Where the flames are seen from behind the tunnel's frame, and its top. */
const FLAME_MIDDLE_METERS = 9.7;
const FRAME_TOP_METERS = 2.85;

const { leftLight, rightLight, leftMeters, rightMeters } = flameUniforms;
/** The two as the room has them, from far: one line, nearer the stronger. */
const roomLight = uniform(new Vector3());
const roomMeters = uniform(1);
const roomAside = uniform(0);

/** What one engine gives, and how far behind its nozzle it shines. */
type Shine = { color: Vector3; meters: number };

/**
 * Sets the light of the engines' flames. All black, it costs nothing.
 * @hot
 */
export const shineEngines = (left: Shine, right: Shine): void => {
  const both = left.color.x + right.color.x;

  leftLight.value.copy(left.color);
  rightLight.value.copy(right.color);
  leftMeters.value = Math.min(LONGEST_METERS, left.meters);
  rightMeters.value = Math.min(LONGEST_METERS, right.meters);
  roomLight.value.copy(left.color).add(right.color).multiplyScalar(0.5);
  roomMeters.value = Math.min(
    LONGEST_METERS,
    Math.max(left.meters, right.meters),
  );
  roomAside.value =
    both > 0 ? (ASIDE_METERS * (right.color.x - left.color.x)) / both : 0;
};

/** What comes up from the floor under the flames, which faces the sky. */
const floorGlow = (place: Node<"vec3">, up: Node<"float">): Node<"vec3"> => {
  const away = place.z.sub(FLAME_MIDDLE_METERS);
  const apart = away.mul(away).add(place.x.mul(place.x));

  return roomLight.mul(
    up
      .oneMinus()
      .mul(0.5)
      .pow(2)
      .mul(FLOOR_BOUNCE * FLOOR_REACH_SQUARED)
      .div(apart.add(FLOOR_REACH_SQUARED)),
  );
};

/** How far a surface faces a flame as thick as it is, not as a thread. */
const thickened = (grazed: Node<"float">): Node<"float"> => {
  const part = grazed.add(NEAR_THICKNESS).max(0);

  return grazed
    .greaterThan(NEAR_THICKNESS)
    .select(grazed, part.mul(part).div(4 * NEAR_THICKNESS));
};

/** The jet's own: bright without burning out, and soft where it is grazed. */
const heldBack = (light: Node<"vec3">): Node<"vec3"> =>
  light.mul(NEAR_COLOR).div(light.x.div(NEAR_LIMIT).add(1));

/** The part of a line of light past a point that reaches across, and along. */
const beyond = (ahead: Node<"float">, apartSquared: Node<"float">) =>
  ahead.mul(ahead).add(apartSquared).inverseSqrt();

/** What the lit mouth of the exhaust tunnel gives to what is before it. */
const mouthGlow = (place: Node<"vec3">, facing: Node<"vec3">): Node<"vec3"> => {
  const to = vec3(0, TUNNEL.heightMeters, TUNNEL.mouthMeters).sub(place);
  const squared = dot(to, to).toVar();
  const facingEach = to.z.max(0).mul(dot(to, facing).max(0)).div(squared);

  return MOUTH_COLOR.mul(
    facingEach
      .div(squared.add(MOUTH_SPREAD_SQUARED))
      .mul(fireStrength)
      .mul(MOUTH_STRENGTH),
  );
};

/** What a point ahead of the nozzles sees of the flames past the jet. */
const pastNozzle = (
  apartSquared: Node<"float">,
  from: Node<"float">,
): Node<"float"> => {
  const slope = apartSquared.sqrt().div(from.add(1).max(0.01));

  return from
    .lessThan(-1)
    .select(1, smoothstep(HIDDEN_SLOPE, SEEN_SLOPE, slope));
};

/** What the walls send back of both, on the jet from behind it only. */
const returnedGlow = (
  place: Node<"vec3">,
  facingAft: Node<"float">,
  isNear: boolean,
): Node<"vec3"> => {
  const taken = isNear
    ? facingAft.max(0).pow(2).mul(NEAR_BOUNCE)
    : facingAft.mul(0.5).add(0.5);

  return roomLight.mul(
    smoothstep(ROOM_FRONT_METERS, ROOM_BACK_METERS, place.z)
      .mul(taken)
      .mul(roomMeters)
      .mul(BOUNCE),
  );
};

/** The shade the tunnel's frame throws on the floor and the walls behind it. */
const pastFrame = (place: Node<"vec3">): Node<"float"> => {
  const behind = place.z.sub(TUNNEL.mouthMeters + 0.4).toVar();
  const share = behind
    .div(place.z.sub(FLAME_MIDDLE_METERS).max(0.1))
    .clamp(0, 1);
  const across = place.x.mul(share.oneMinus()).abs();
  const up = place.y.mul(share.oneMinus());
  const soft = share.mul(0.5).add(0.06);
  const isOutside = smoothstep(
    float(TUNNEL.frameHalfWidthMeters).sub(soft),
    float(TUNNEL.frameHalfWidthMeters).add(soft),
    across,
  ).max(
    smoothstep(
      float(FRAME_TOP_METERS).sub(soft),
      float(FRAME_TOP_METERS).add(soft),
      up,
    ),
  );

  return behind.greaterThan(0).select(isOutside, 1);
};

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

    If(roomLight.x.greaterThan(0), () => {
      const isRight = place.x.greaterThan(0);
      const light = isNear
        ? vec3(isRight.select(rightLight, leftLight))
        : roomLight;
      const lengthMeters = isNear
        ? float(isRight.select(rightMeters, leftMeters))
        : roomMeters;
      const aside = isNear
        ? place.x.abs().sub(ASIDE_METERS)
        : place.x.sub(roomAside);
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
      const grazed = turned.mul(aside).add(y.mul(up)).negate();
      const toFlame = isNear ? thickened(grazed.toVar()) : grazed;
      const direct = toFlame
        .mul(across)
        .add(z.mul(near.sub(far)))
        .max(0);
      const seen = pastNozzle(apart, from);
      const kept = isNear ? float(NEAR_GAIN) : pastFrame(place);
      const all = light
        .mul(direct.mul(seen).mul(kept))
        .add(returnedGlow(place, z, isNear))
        .add(
          isNear
            ? mouthGlow(place, facing).mul(pastHull(place, facing))
            : mouthGlow(place, facing),
        );

      lit.assign(isNear ? heldBack(all.add(floorGlow(place, y))) : all);
    });

    return lit;
  })();

/** The side of a surface the eye sees, for one that says not which it is. */
export const seenSide = (
  slope: Node<"vec3">,
  toEye: Node<"vec3">,
): Node<"vec3"> => slope.mul(dot(slope, toEye).sign());
