import type { DataTexture, Mesh, MeshStandardMaterial } from "three";
import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  dot,
  float,
  mix,
  positionView,
  positionViewDirection,
  smoothstep,
  texture,
  textureBicubicLevel,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { placeBehindSurface } from "@/headset/pictureLens";
import { linearColor } from "@/scene/linearColor";
import { type FloorStreaks, withoutLamps } from "./FloorStreaks";
import { engineGlow } from "./engineGlow";
import { createRipples } from "./FloorRipples";
import { flameGloss } from "./flameGloss";
import { jointsOnFloor, openByWheels, tyreMarks } from "./FloorWear";
import type { Lighting } from "./Lighting";
import { type PlanarReflection, REFLECTION_HEIGHT } from "./PlanarReflection";

/** How far past the floor what it reflects is, about: the jet and the lamps. */
const MIRRORED_METERS = 5;
/** Mipmaps up, at best and for each unit of roughness, where it is smooth. */
const SHARPEST_LEVEL = 1;
const BLUR = 7;
/** Where the floor is wet, and where it is only polished: roughnesses. */
const WET = 0.12;
const POLISHED = 0.24;
/** Of its gloss, what a polished patch keeps. */
const POLISHED_GLOSS = 0.65;
/** Mipmaps up the wet patches are read, for their edges to be 0.4 m wide. */
const PATCH_BLUR = 4;
/** Of the waves' push, what a lamp's streak takes: more is ragged. */
const LAMP_PUSH = 0.5;
/** Of a lamp's streak, for the light its mirror image has lost. */
const STREAK_GAIN = 1.25;
/** Of what is no lamp, how much is seen drawn out, and how much of it all. */
const DRAWN_OUT = 0.78;
const SHAPE_GAIN = 4.8;
/** The most of it all, far off: twice a mirror's, for its blur dims it. */
const MOST_SHAPE = 1.9;
/** Of the shade under what stands on the floor, what falls on its reflection. */
const SHAPE_SHADE = 0.35;
/** Tiles of ripples in one of the floor's 7 m: long waves, and shorter ones. */
const SLOW_TILES = 1.3;
const FINE_TILES = 7.3;
/** How steep they are at most. */
const SLOW_SLOPE = 0.01;
const FINE_SLOPE = 0.004;
/** How steep they may be for each unit of `calm`, for them to fold nothing. */
const SLOW_CALM = 0.18;
const FINE_CALM = 0.045;
/** How much of a reflection the floor's haze takes: in clouds, then close by. */
const SLOW_HAZE = 0.09;
const FINE_HAZE = 0.3;
/** How much more of a lamp's streak it takes. */
const GLINT_HAZE = 0.4;
/** Of `calm`, what makes the haze and the scratches as plain as they get. */
const NEARNESS = 14;
/** What a scratch, a tyre's rubber and a joint take of it. */
const SCRATCH_DULL = 0.6;
const RUBBER_DULL = 0.4;
const JOINT_DULL = 0.65;
/** How much the floor's own grey changes in clouds. */
const STAIN = 0.3;
/** Of the light met head on: concrete under a coat of resin. */
const FACING_REFLECTANCE = 0.045;

/** How much more its waves break the image of a flame than that of a leg. */
const FLAME_PUSH = 9;

type FloorReflections = {
  reflection: PlanarReflection;
  /** Its lamps, drawn out */
  streaks: FloorStreaks;
  /** What stands on the floor, drawn out less */
  shapes: FloorStreaks;
};

/** A point of the floor, as its reflection depends on it. */
type FloorSurface = {
  roughness: Node<"float">;
  /** Its slopes, across and down */
  slopes: Node<"vec2">;
  /** Of what is no lamp, the share it sends back */
  gloss: Node<"float">;
  /** Of anything, a lamp too, the share its wear leaves */
  sheen: Node<"float">;
  /** Of a lamp's streak, what its haze leaves: a grazing light shows it all */
  glint: Node<"float">;
  /** Its own grey, 1 being clean concrete */
  shade: Node<"float">;
};

const up = vec3(0, 1, 0).transformDirection(cameraViewMatrix);

/** Schlick's share of the light sent back by a level floor. */
const fresnel = dot(positionViewDirection, up)
  .saturate()
  .oneMinus()
  .pow(5)
  .mul(1 - FACING_REFLECTANCE)
  .add(FACING_REFLECTANCE);

/** Where a far light seen in a direction is, in the window. */
const placeOf = (direction: Node<"vec3">): Node<"vec2"> =>
  cameraProjectionMatrix
    .mul(vec4(direction.xy, 0, 0))
    .xy.div(direction.z.negate().max(0.1))
    .mul(-0.5);

/** How far the floor's waves push a reflection, as shares of the window. */
const bend = (waves: Node<"vec2">): Node<"vec2"> => {
  const view = positionViewDirection.negate();
  const normal = vec3(waves.x, 1, waves.y.negate())
    .normalize()
    .transformDirection(cameraViewMatrix);

  return placeOf(view.reflect(normal)).sub(placeOf(view.reflect(up)));
};

/**
 * What the floor sends back: crisp where it is smooth, and drawn out towards
 * the visitor where it is rough, as wet concrete is in patches.
 */
const reflect = (
  { reflection, streaks, shapes }: FloorReflections,
  { roughness, slopes, gloss, sheen, glint }: FloorSurface,
  openness: Node<"float">,
): Node<"vec3"> => {
  const level = roughness.mul(BLUR).add(SHARPEST_LEVEL);
  const seen = placeBehindSurface(MIRRORED_METERS);
  const mirrored = vec2(seen.x.oneMinus(), seen.y);
  const push = bend(slopes);
  const texel = mirrored.add(push).div(vec2(1, REFLECTION_HEIGHT));
  const lampTexel = mirrored
    .add(push.mul(LAMP_PUSH))
    .div(vec2(1, REFLECTION_HEIGHT));

  const sharp = textureBicubicLevel(
    texture(reflection.target.texture, texel),
    level,
  ).rgb;
  const drawnOut = texture(shapes.target.texture, texel).rgb;
  const standing = mix(withoutLamps(sharp), drawnOut, DRAWN_OUT)
    .mul(gloss)
    .mul(fresnel.mul(SHAPE_GAIN).min(MOST_SHAPE))
    .mul(mix(float(1), openness, SHAPE_SHADE));

  return texture(streaks.target.texture, lampTexel)
    .rgb.mul(STREAK_GAIN)
    .mul(glint)
    .mul(openness)
    .mul(fresnel)
    .add(standing)
    .mul(sheen);
};

/**
 * How steep a wave may be here. A slope moves a reflection by an angle, while
 * the wave itself is seen smaller the farther and the flatter it lies: past
 * this it moves one more than its own length, which tears it into gravel.
 */
const calm = dot(positionViewDirection, up)
  .max(0)
  .div(positionView.length().max(1));

/** The floor's wet patches, its long waves and its wear. */
const surfaceOf = (
  { roughnessMap }: MeshStandardMaterial,
  ripples: DataTexture,
  hasFineRipples: boolean,
): FloorSurface => {
  const roughness = roughnessMap
    ? texture(roughnessMap).bias(float(PATCH_BLUR)).y
    : float(0.2);
  const wetness = smoothstep(WET, POLISHED, roughness).oneMinus();
  const gloss = mix(float(POLISHED_GLOSS), float(1), wetness);
  const read = (tiles: number): Node<"vec4"> =>
    texture(ripples, uv().mul(tiles));
  const slow = read(SLOW_TILES);
  const clouds = slow.z.mul(2).sub(1);
  const rubber = tyreMarks(clouds);
  const joints = jointsOnFloor();
  const slopes = slow.xy.mul(2).sub(1).mul(calm.mul(SLOW_CALM).min(SLOW_SLOPE));
  const sheen = clouds
    .mul(SLOW_HAZE)
    .oneMinus()
    .mul(rubber.mul(RUBBER_DULL).oneMinus())
    .mul(joints.mul(JOINT_DULL).oneMinus());
  const shade = clouds
    .mul(STAIN)
    .add(1)
    .mul(rubber.add(joints).oneMinus().max(0.2));

  if (!hasFineRipples) {
    return { roughness, slopes, gloss, sheen, glint: float(1), shade };
  }

  const fine = read(FINE_TILES);
  const lean = fine.xy.mul(2).sub(1);
  // Here and there and close by, or the eye finds the tile's repeats
  const worn = clouds.add(0.8).saturate().mul(calm.mul(NEARNESS).saturate());
  const haze = fine.z.mul(2).sub(1).mul(worn);
  const scratches = fine.w.mul(SCRATCH_DULL).mul(worn);

  return {
    roughness,
    slopes: slopes.add(lean.mul(calm.mul(FINE_CALM).min(FINE_SLOPE))),
    gloss,
    sheen: sheen.mul(haze.mul(FINE_HAZE).add(scratches).oneMinus()),
    glint: haze.mul(GLINT_HAZE).oneMinus(),
    shade,
  };
};

/** The floor: the light baked on it, and what stands over it reflected. */
export class FloorMaterial extends MeshBasicNodeMaterial {
  protected readonly _ripples = createRipples();

  /**
   * @param floor The loaded floor, with its maps
   * @param lighting The hangar's light
   * @param reflections What it reflects, crisp and drawn out
   * @param hasFineRipples Whether they break what stands on it: one more read
   */
  constructor(
    floor: Mesh,
    lighting: Lighting,
    reflections: FloorReflections,
    hasFineRipples: boolean,
  ) {
    super();

    const source = floor.material as MeshStandardMaterial;
    const surface = surfaceOf(source, this._ripples, hasFineRipples);
    const light = lighting.lightOn("Floor") ?? vec3(0);

    const seen = linearColor(source.color)
      .mul(light.add(engineGlow(vec3(0, 1, 0))))
      .mul(surface.shade)
      .add(reflect(reflections, surface, lighting.floorOpenness()))
      .add(flameGloss(surface.slopes.mul(FLAME_PUSH)).mul(surface.sheen))
      .mul(openByWheels());

    // As it is, less than no blue too: see `emberColor`
    this.fragmentNode = vec4(seen, 1);
  }

  override dispose(): void {
    super.dispose();
    this._ripples.dispose();
  }
}
