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
import { flameColors, strongestOf } from "./flameColors";
import { FLAME, flameUniforms } from "./flameLines";
import { pastHull, pastNozzle } from "./hullShade";
import { fireStrength, TUNNEL } from "./tunnelFire";

const {
  exitMeters: EXIT_METERS,
  heightMeters: HEIGHT_METERS,
  asideMeters: ASIDE_METERS,
} = FLAME;
/** The hot gas inside a nozzle, which its petals see. */
const INSIDE_METERS = 0.75;
/** Nearer to a flame's axis than this, what faces it is a nozzle's inside. */
const INSIDE_RADIUS_METERS = 0.47;
/** Nearer than this the light is as at this: a flame is no thread. */
const FLAME_RADIUS_SQUARED = 0.1;
/**
 * The jet is close to them. Its light is bent off before this, for the petals
 * not to burn out, and is as it falls where there is little of it: one share
 * for all left the wings and the tails with a tenth of what they see.
 */
const NEAR_LIMIT = 40;
/** What an eye that is used to the fire makes of it, on a paint so dark. */
const NEAR_GAIN = 4;
/** A thick flame still lights a skin that a line would only graze, in metres. */
const NEAR_THICKNESS = 0.45;
/** Where a flame is white with heat, behind its exit, and how much more it gives. */
const ROOT_METERS = 0.8;
const ROOT_GAIN = 30;
/** Of the fire's light, what the floor it lights sends up to the jet's belly. */
const FLOOR_BOUNCE = 0.3;
/** How far from the middle of that a quarter of it is left: none at the nose. */
const FLOOR_REACH_SQUARED = 20;
/** What the glow round a flame's root gives the skin just ahead of its nozzle. */
const NACELLE_GLOW = 0.4;
const NACELLE_METERS = 0.7;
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
  const onLeft = Math.max(left.color.x, left.color.y, left.color.z);
  const onRight = Math.max(right.color.x, right.color.y, right.color.z);
  const both = onLeft + onRight;

  leftLight.value.copy(left.color);
  rightLight.value.copy(right.color);
  leftMeters.value = Math.min(LONGEST_METERS, left.meters);
  rightMeters.value = Math.min(LONGEST_METERS, right.meters);
  roomLight.value.copy(left.color).add(right.color).multiplyScalar(0.5);
  roomMeters.value = Math.min(
    LONGEST_METERS,
    Math.max(left.meters, right.meters),
  );
  roomAside.value = both > 0 ? (ASIDE_METERS * (onRight - onLeft)) / both : 0;
};

/** What comes up from the floor under the flames, which faces the sky. */
const floorGlow = (place: Node<"vec3">, up: Node<"float">): Node<"vec3"> => {
  const away = place.z.sub(FLAME_MIDDLE_METERS);
  const apart = away.mul(away).add(place.x.mul(place.x));
  const facingIt = up.oneMinus().mul(0.5);
  const near = float(FLOOR_REACH_SQUARED).div(apart.add(FLOOR_REACH_SQUARED));

  return roomLight.mul(facingIt.mul(near).pow(2).mul(FLOOR_BOUNCE));
};

/** How far a surface faces a flame as thick as it is, not as a thread. */
const thickened = (grazed: Node<"float">): Node<"float"> => {
  const part = grazed.add(NEAR_THICKNESS).max(0);

  return grazed
    .greaterThan(NEAR_THICKNESS)
    .select(grazed, part.mul(part).div(4 * NEAR_THICKNESS));
};

/**
 * What the lip does not hide of the glow round a flame: the last of a nacelle
 * is grazed by it, or it would be black beside the brightest thing there is.
 */
const nacelleGlow = (
  ahead: Node<"float">,
  squared: Node<"float">,
): Node<"float"> =>
  ahead.max(0).div(-NACELLE_METERS).exp().mul(NACELLE_GLOW).div(squared.add(1));

/** The jet's own: bright without burning out, and soft where it is grazed. */
const heldBack = (light: Node<"vec3">): Node<"vec3"> =>
  light.mul(flameColors.onPaint).div(strongestOf(light).div(NEAR_LIMIT).add(1));

/** The part of a line of light past a point that reaches across, and along. */
const beyond = (ahead: Node<"float">, apartSquared: Node<"float">) =>
  ahead.mul(ahead).add(apartSquared).inverseSqrt();

/** What the lit mouth of the exhaust tunnel gives to what is before it. */
const mouthGlow = (place: Node<"vec3">, facing: Node<"vec3">): Node<"vec3"> => {
  const to = vec3(0, TUNNEL.heightMeters, TUNNEL.mouthMeters).sub(place);
  const squared = dot(to, to).toVar();
  const facingEach = to.z.max(0).mul(dot(to, facing).max(0)).div(squared);

  return flameColors.mouth.mul(
    facingEach
      .div(squared.add(MOUTH_SPREAD_SQUARED))
      .mul(fireStrength)
      .mul(MOUTH_STRENGTH),
  );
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

/** The light of a line along the jet on a surface, as it is seen from there. */
type Line = {
  /** Its ends, from the point on, along the jet */
  from: Node<"float">;
  to: Node<"float">;
  apartSquared: Node<"float">;
  /** How far its axis stands over the surface's plane, straight across */
  over: Node<"float">;
  facingAft: Node<"float">;
};

/** What a real line gives a surface that faces it, summed along it. */
const lineGlow = (line: Line): Node<"float"> => {
  const { from, to, apartSquared, over, facingAft } = line;
  const near = beyond(from, apartSquared).toVar();
  const far = beyond(to, apartSquared).toVar();
  const across = to.mul(far).sub(from.mul(near)).div(apartSquared);

  return over
    .mul(across)
    .add(facingAft.mul(near.sub(far)))
    .max(0);
};

/** The flames on the room, as one, with the shade of the tunnel's frame. */
const roomGlow = (place: Node<"vec3">, facing: Node<"vec3">): Node<"vec3"> => {
  const aside = place.x.sub(roomAside);
  const up = place.y.sub(HEIGHT_METERS);
  const from = place.z.negate().add(EXIT_METERS).toVar();
  const apartSquared = aside
    .mul(aside)
    .add(up.mul(up))
    .add(FLAME_RADIUS_SQUARED)
    .toVar();
  const slope = apartSquared.sqrt().div(from.add(1).max(0.01));
  const seen = from
    .lessThan(-1)
    .select(1, smoothstep(HIDDEN_SLOPE, SEEN_SLOPE, slope));
  const direct = lineGlow({
    from,
    to: from.add(roomMeters),
    apartSquared,
    over: facing.x.mul(aside).add(facing.y.mul(up)).negate(),
    facingAft: facing.z,
  });

  return roomLight
    .mul(direct.mul(seen).mul(pastFrame(place)))
    .add(returnedGlow(place, facing.z, false))
    .add(mouthGlow(place, facing));
};

/** The nearer flame on the jet, cut off by its nozzle, and the mouth's fire. */
const jetGlow = (place: Node<"vec3">, facing: Node<"vec3">): Node<"vec3"> => {
  const isRight = place.x.greaterThan(0);
  const light = vec3(isRight.select(rightLight, leftLight));
  const lengthMeters = float(isRight.select(rightMeters, leftMeters));
  const aside = place.x.sub(isRight.select(ASIDE_METERS, -ASIDE_METERS));
  const up = place.y.sub(HEIGHT_METERS);
  const squared = aside.mul(aside).add(up.mul(up)).toVar();
  const apart = squared.sqrt().toVar();
  const over = facing.x.mul(aside).add(facing.y.mul(up)).negate().toVar();
  const ahead = place.z.negate().add(EXIT_METERS).toVar();
  const isInNozzle = apart
    .lessThan(INSIDE_RADIUS_METERS)
    .and(over.greaterThan(0));
  const to = ahead.add(lengthMeters).toVar();
  const from = isInNozzle
    .select(ahead.sub(INSIDE_METERS), pastNozzle(place, apart, facing.y))
    .min(to);
  const fromRoot = ahead.add(ROOT_METERS);
  const root = float(ROOT_GAIN)
    .div(squared.add(fromRoot.mul(fromRoot)).add(1))
    .add(1);
  const direct = lineGlow({
    from: from.toVar(),
    to,
    apartSquared: squared.add(FLAME_RADIUS_SQUARED).toVar(),
    over: thickened(over),
    facingAft: facing.z,
  });

  return heldBack(
    light
      .mul(direct.mul(root).mul(NEAR_GAIN).add(nacelleGlow(ahead, squared)))
      .add(returnedGlow(place, facing.z, true))
      .add(mouthGlow(place, facing).mul(pastHull(place, facing)))
      .add(floorGlow(place, facing.y)),
  );
};

/**
 * What the flames light, each a line of light behind its nozzle, worked out
 * whole: a surface facing them takes what a real line gives.
 * @param facing Which way the surface faces, in the scene
 * @param isNear Whether it is the jet: it tells one flame from the other, sees
 * into the nozzles, and lies in their shade
 */
export const engineGlow = (
  facing: Node<"vec3">,
  isNear = false,
): Node<"vec3"> =>
  Fn(() => {
    const lit = vec3(0).toVar();

    // Read before the branch, where it is still the same for all
    const faced = facing.toVar();
    const place = positionWorld.toVar();

    If(strongestOf(roomLight).greaterThan(0), () => {
      lit.assign(isNear ? jetGlow(place, faced) : roomGlow(place, faced));
    });

    return lit;
  })();

/** The side of a surface the eye sees, for one that says not which it is. */
export const seenSide = (
  slope: Node<"vec3">,
  toEye: Node<"vec3">,
): Node<"vec3"> => slope.mul(dot(slope, toEye).sign());
