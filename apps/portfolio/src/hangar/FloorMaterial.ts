import type { DataTexture, Mesh, MeshStandardMaterial } from "three";
import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  dot,
  float,
  mix,
  positionViewDirection,
  screenUV,
  smoothstep,
  texture,
  textureBicubicLevel,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";
import { type FloorStreaks, withoutLamps } from "./FloorStreaks";
import { createRipples } from "./FloorRipples";
import type { Lighting } from "./Lighting";
import { type PlanarReflection, REFLECTION_HEIGHT } from "./PlanarReflection";

/** Mipmaps up, at best and for each unit of roughness, where it is smooth. */
const SHARPEST_LEVEL = 0.5;
const BLUR = 5;
/** Where the floor is wet, and where it is only polished: roughnesses. */
const WET = 0.12;
const POLISHED = 0.24;
/** Of its gloss, what a polished patch keeps. */
const POLISHED_GLOSS = 0.5;
/** Mipmaps up the wet patches are read, for their edges to be 0.2 m wide. */
const PATCH_BLUR = 3;
/** Past this it is a lamp, read this many mipmaps up: crisp, it is a hard bar. */
const LAMP_FROM = 0.1;
const LAMP_LEVEL = 3;
/** Of the ripples' push, what a lamp's own reflection takes: more is ragged. */
const LAMP_PUSH = 0.35;
/** Of a lamp's own reflection, what is left of it beside its streak. */
const LAMP_SHARE = 0.24;
/** Of what is no lamp, how much is seen drawn out, and how much of it all. */
const DRAWN_OUT = 0.7;
const SHAPE_GAIN = 4.8;
/** The most of it all, far off: twice a mirror's, for its blur dims it. */
const MOST_SHAPE = 1.9;
/** Of the shade under what stands on the floor, what falls on its reflection. */
const SHAPE_SHADE = 0.35;
/** Tiles of ripples in one of the floor's 7 m: slow waves, and fine ones. */
const SLOW_TILES = 1.3;
const FINE_TILES = 5.7;
/** How steep they are. */
const SLOW_SLOPE = 0.005;
const FINE_SLOPE = 0.0055;
/** How much of a reflection the fine ones break. */
const BREAK = 0.7;
/** Of the light met head on: concrete under a coat of resin. */
const FACING_REFLECTANCE = 0.045;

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
  { roughness, slopes, gloss }: FloorSurface,
  openness: Node<"float">,
): Node<"vec3"> => {
  const level = roughness.mul(BLUR).add(SHARPEST_LEVEL);
  const mirrored = vec2(screenUV.x.oneMinus(), screenUV.y);
  const push = bend(slopes);
  const texel = mirrored.add(push).div(vec2(1, REFLECTION_HEIGHT));
  const lampTexel = mirrored
    .add(push.mul(LAMP_PUSH))
    .div(vec2(1, REFLECTION_HEIGHT));

  const read = (place: Node<"vec2">, height: Node<"float">): Node<"vec3"> =>
    textureBicubicLevel(texture(reflection.target.texture, place), height).rgb;

  const drawnOut = texture(shapes.target.texture, texel).rgb;
  const standing = mix(withoutLamps(read(texel, level)), drawnOut, DRAWN_OUT)
    .mul(gloss)
    .mul(fresnel.mul(SHAPE_GAIN).min(MOST_SHAPE))
    .mul(mix(float(1), openness, SHAPE_SHADE));
  const lamps = read(lampTexel, float(LAMP_LEVEL)).sub(LAMP_FROM).max(0);

  return texture(streaks.target.texture, lampTexel)
    .rgb.add(lamps.mul(LAMP_SHARE))
    .mul(openness)
    .mul(fresnel)
    .add(standing);
};

/** The floor's wet patches, and the ripples all over it. */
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
  const read = (tiles: number): Node<"vec3"> =>
    texture(ripples, uv().mul(tiles)).xyz.mul(2).sub(1);
  const slow = read(SLOW_TILES);
  const slopes = slow.xy.mul(SLOW_SLOPE);

  if (!hasFineRipples) return { roughness, slopes, gloss };

  // Stronger here and there, or the eye finds the tile's repeats
  const fine = read(FINE_TILES).mul(slow.z.mul(1.5).add(0.6).saturate());

  return {
    roughness,
    slopes: slopes.add(fine.xy.mul(FINE_SLOPE)),
    gloss: gloss.mul(fine.z.mul(BREAK).add(1)),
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

    this.colorNode = linearColor(source.color)
      .mul(light)
      .add(reflect(reflections, surface, lighting.floorOpenness()));
  }

  override dispose(): void {
    super.dispose();
    this._ripples.dispose();
  }
}
