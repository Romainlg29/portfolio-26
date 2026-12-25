import { Color, Vector3 } from "three";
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

/** Towards the sun: a clear afternoon, 28 degrees up. */
export const SUN_DIRECTION = new Vector3(0.52, 0.47, -0.72).normalize();
export const SUN_COLOR = new Color(1, 0.93, 0.82);

const HORIZON = vec3(0.74, 0.97, 1.2);
const ZENITH = vec3(0.035, 0.17, 0.66);
/** How fast the blue deepens above the horizon. */
const DEEPENS = 5.2;
/** Metres in which two thirds of what is seen is lost in the haze. */
const HAZE_METERS = 38_000;

export const sunDirection = uniform(SUN_DIRECTION);
/** The colour of its light, for what works out its own shade. */
export const sunLight = vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b);

type Vector = Node<"vec3">;

/** How much of the sun's glare is in a direction, 0 to 1. */
export const towardsSun = (direction: Vector): Node<"float"> =>
  max(dot(direction, sunDirection), 0);

/** The light of the sky from a direction, without the sun itself. */
export const skyColor = (direction: Vector): Vector => {
  const height = max(direction.y, 0);
  const blue = exp(height.mul(-DEEPENS)).oneMinus();
  const facing = towardsSun(direction);
  const glare = pow(facing, 6).mul(0.16).add(pow(facing, 60).mul(0.3));

  return mix(HORIZON, ZENITH, blue).add(sunLight.mul(glare));
};

/** The sun's disc and what the eye scatters round it. */
export const sunDisc = (direction: Vector): Vector => {
  const facing = towardsSun(direction);
  const disc = pow(facing, 24_000).mul(40);
  const bloom = pow(facing, 900).mul(1.4);

  return sunLight.mul(disc.add(bloom));
};

/** From the eye to the point that is drawn. */
export const eyeDirection = (): Vector =>
  normalize(positionWorld.sub(cameraPosition));

/** What the haze takes of a point's light, 0 to 1. */
export const hazeShare = (): Node<"float"> =>
  exp(positionWorld.sub(cameraPosition).length().div(-HAZE_METERS)).oneMinus();

/** What the haze gives instead: the sky at the horizon. */
export const hazeColor = (): Vector => {
  const direction = eyeDirection();

  return skyColor(vec3(direction.x, float(0), direction.z).normalize());
};

/** A colour as it is seen from the eye, through the air between. */
export const throughAir = (color: Vector): Vector =>
  mix(color, hazeColor(), hazeShare());
