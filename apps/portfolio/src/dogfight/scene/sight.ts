import { Vector3 } from "three";
import {
  acesFilmicToneMapping,
  Fn,
  mix,
  screenUV,
  uniform,
  vec3,
} from "three/tsl";
import type { Node, WebGPURenderer } from "three/webgpu";
import { solidScene } from "../clouds/solidScene";
import { type Air, CLEAR_DAY } from "../sky/airOf";

/**
 * What the helmet's cameras make of the world outside. Night vision gathers what
 * light there is. The thermal one has no use for light: it shows what is warm.
 */

/** What is nearer is the pilot's own cockpit and jet, seen as they are. */
export const OWN_METERS = 14;

/**
 * What an infrared camera makes of each colour: a clear sky and the sea are
 * cold and dark, clouds and fire are bright.
 */
const LIGHTNESS = vec3(0.3, 0.6, 0.1);
/** How much darker what is blue gets. */
const COLDNESS = 1.9;
const LEAST_BLUE = 0.004;
/** What the helmet's picture is tinted with, as such pictures are. */
const PHOSPHOR = vec3(0.72, 1, 0.8);
/** The cameras bring most of the light back that is not there, and not all. */
const GATHERS = 0.78;
/** How strongly the thermal picture sets off what is warm. */
const CONTRAST = 0.8;
/** What is hardly warm is darker still, for what is hot to stand out. */
const DARKENS = 1.4;
/** A storm's cloud is all one warmth, and is turned down for a jet to show before it. */
const STORM_WARMTH = 0.5;

/**
 * What each colour of this light is multiplied by to be nearly as by day. Night vision
 * is that much stronger than eyes, and warmth does not change with the light.
 */
export const gain = new Vector3(1, 1, 1);

const gained = uniform(gain);
/** How much of the weather's own warmth the thermal picture keeps */
const warmth = uniform(1);
const night = uniform(0);
const thermal = uniform(0);
/** The same for a headset, where what is drawn sees to it by itself */
const wornThermal = uniform(0);
/** What is that near, as the depth has it */
const ownDepth = uniform(0);

/** Has the cameras suit the light that there is, and the weather. */
export const suitSight = (
  { white }: Pick<Air, "white">,
  isStorm: boolean,
): void => {
  warmth.value = isStorm ? STORM_WARMTH : 1;
  const [red, green, blue] = CLEAR_DAY.white;

  gain.set(
    Math.max(red / white.x, 1) ** GATHERS,
    Math.max(green / white.y, 1) ** GATHERS,
    Math.max(blue / white.z, 1) ** GATHERS,
  );
};

/**
 * Has the world outside be shown so.
 * @param isWorn Whether it is by a headset
 * @hot
 */
export const showSight = (
  isNightView: boolean,
  isThermalView: boolean,
  isWorn: boolean,
): void => {
  night.value = Number(isNightView);
  thermal.value = Number(isThermalView);
  wornThermal.value = Number(isThermalView && isWorn);
};

/** @param near How near the camera sees at all, in metres */
export const setOwnDepth = (near: number): void => {
  ownDepth.value = near / OWN_METERS;
};

/** How warm something looks, by its colour. */
const warmthOf = (color: Node<"vec3">): Node<"float"> => {
  const lit = color.mul(gained).toVar();
  const redness = lit.x.div(lit.z.max(LEAST_BLUE)).min(1.5);

  return lit.dot(LIGHTNESS).mul(redness.pow(COLDNESS));
};

/** What is warm in white, and what is cold in black, however hot it is. */
const greyOf = (color: Node<"vec3">): Node<"float"> =>
  warmthOf(color)
    .max(0)
    .mul(warmth)
    .pow(DARKENS)
    .mul(-CONTRAST)
    .exp()
    .oneMinus();

/**
 * What a thing gives for a warmth to be read from it again, whatever light there
 * is. It is white as metal at 1.
 */
export const glowing = (heat: Node<"float">): Node<"vec3"> =>
  vec3(heat).div(gained).div(warmth);

/**
 * A colour as a headset's wearer has it, where no picture is there to be turned
 * after it is drawn. On the page it stays as it is.
 */
export const asWorn = (color: Node<"vec3">): Node<"vec3"> =>
  mix(color, vec3(greyOf(color)), wornThermal);

/**
 * How the picture is turned to the screen's colours: as film does, but for what
 * a camera of the helmet shows, which is all that is not the pilot's own jet.
 * By being here it takes in what is seen through too, flames and smoke.
 */
export const createSightMapping = (renderer: WebGPURenderer) =>
  Fn(([color, exposure]: [Node<"vec3">, Node<"float">]) => {
    const depth = (
      solidScene.depth as unknown as {
        sample: (place: Node<"vec2">) => Node<"vec4">;
      }
    ).sample(screenUV);
    const nearness = renderer.reversedDepthBuffer
      ? depth.x
      : depth.x.oneMinus();
    const isOutside = nearness.lessThan(ownDepth).toFloat();
    const amplified = PHOSPHOR.mul(warmthOf(color));
    const seen = mix(color, amplified, night.mul(isOutside));
    const film = acesFilmicToneMapping(seen, exposure) as Node<"vec3">;

    return mix(film, vec3(greyOf(color)), thermal.mul(isOutside));
  });
