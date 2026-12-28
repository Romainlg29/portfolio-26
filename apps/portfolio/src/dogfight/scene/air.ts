import { Vector3 } from "three";
import {
  cameraPosition,
  dot,
  exp,
  float,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  uniform,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { type Air, createAir } from "../sky/airOf";

/**
 * Towards the sun: a clear afternoon, 28 degrees up. By night the full moon is
 * there: the shades of the land are worked out once, for this way of the light.
 */
export const SUN_DIRECTION = new Vector3(0.52, 0.47, -0.72).normalize();

/** How fast the blue deepens above the horizon. */
const DEEPENS = 5.2;

/** The air as it is where the eye is. What is drawn by it reads the below. */
const air = createAir();

export const sunDirection = uniform(SUN_DIRECTION);
/** The colour of its light, for what works out its own shade. */
export const sunLight = uniform(air.sun);
/** The light of all the sky, of what it gives by day. */
export const skyLight = uniform(air.sky);
/** What is white, as it looks in this light. */
export const whiteLight = uniform(air.white);
export const stars = uniform(air.stars);
/** Whether the sun or the moon itself is seen: 0 where only warmth is. */
export const glareShare = uniform(1);

const horizon = uniform(air.horizon);
const zenith = uniform(air.zenith);
/** Metres in which two thirds of what is seen is lost in the haze. */
const hazeMeters = uniform(air.hazeMeters);

type Vector = Node<"vec3">;

/**
 * Has all be drawn in this air from now on.
 * @hot
 */
export const breathe = (now: Readonly<Air>): void => {
  sunLight.value.copy(now.sun);
  skyLight.value.copy(now.sky);
  whiteLight.value.copy(now.white);
  horizon.value.copy(now.horizon);
  zenith.value.copy(now.zenith);
  hazeMeters.value = now.hazeMeters;
  stars.value = now.stars;
};

/** How much of the sun's glare is in a direction, 0 to 1. */
export const towardsSun = (direction: Vector): Node<"float"> =>
  max(dot(direction, sunDirection), 0);

/** The light of the sky from a direction, without the sun itself. */
export const skyColor = (direction: Vector): Vector => {
  const height = max(direction.y, 0);
  const blue = exp(height.mul(-DEEPENS)).oneMinus();
  const facing = towardsSun(direction);
  const glare = pow(facing, 6).mul(0.16).add(pow(facing, 60).mul(0.3));

  return mix(horizon, zenith, blue).add(sunLight.mul(glare).mul(glareShare));
};

/** The sun's disc and what the eye scatters round it. */
export const sunDisc = (direction: Vector): Vector => {
  const facing = towardsSun(direction);
  const disc = pow(facing, 24_000).mul(40);
  const bloom = pow(facing, 900).mul(1.4);

  return sunLight.mul(disc.add(bloom)).mul(glareShare);
};

/** From the eye to the point that is drawn. */
export const eyeDirection = (): Vector =>
  normalize(positionWorld.sub(cameraPosition));

/** What the haze takes of the light on its way, 0 to 1. */
export const hazeOver = (meters: Node<"float">): Node<"float"> =>
  exp(meters.div(hazeMeters).negate()).oneMinus();

/** What the haze takes of a point's light, 0 to 1. */
export const hazeShare = (): Node<"float"> =>
  hazeOver(positionWorld.sub(cameraPosition).length());

/** What the haze gives where there is no more to be told of its direction. */
export const hazeLight = horizon;

/** What the haze gives instead: the sky at the horizon. */
export const hazeColor = (): Vector => {
  const direction = eyeDirection();

  return skyColor(vec3(direction.x, float(0), direction.z).normalize());
};

/** A colour as it is seen from the eye, through the air between. */
export const throughAir = (color: Vector): Vector =>
  mix(color, hazeColor(), hazeShare());
