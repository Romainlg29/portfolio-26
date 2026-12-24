import type { Mesh, MeshStandardMaterial } from "three";
import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  dot,
  float,
  mix,
  positionViewDirection,
  screenUV,
  texture,
  textureBicubicLevel,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";
import type { FloorStreaks } from "./FloorStreaks";
import type { Lighting } from "./Lighting";
import { type PlanarReflection, REFLECTION_HEIGHT } from "./PlanarReflection";

/** Mipmaps up, at best and for each unit of roughness, where it is smooth. */
const SHARPEST_LEVEL = 0.5;
const BLUR = 5;
/** The roughness past which only the drawn out reflection is left. */
const MATT = 0.8;
/** Past this it is a lamp, read this many mipmaps up: crisp, it is a hard bar. */
const BRIGHTEST_CRISP = 0.1;
const LAMP_LEVEL = 3;
/** Of a lamp's own reflection, what is left of it beside its streak. */
const LAMP_SHARE = 0.3;
/** Of what is no lamp, how much is seen drawn out, and how much of it all. */
const DRAWN_OUT = 0.55;
const SHAPE_GAIN = 1.8;
/** How much of the floor's waves is kept, and how much finer ones are not. */
const WAVES = 0.32;
const WAVE_BLUR = 1.5;
/** Of the light met head on: concrete under a coat of resin. */
const FACING_REFLECTANCE = 0.045;

type FloorReflections = {
  reflection: PlanarReflection;
  /** Its lamps, drawn out */
  streaks: FloorStreaks;
  /** What stands on the floor, drawn out less */
  shapes: FloorStreaks;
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
  place: Node<"vec2">,
  roughness: Node<"float">,
): Node<"vec3"> => {
  const level = roughness.mul(BLUR).add(SHARPEST_LEVEL);
  const texel = place.div(vec2(1, REFLECTION_HEIGHT));

  const read = (height: Node<"float">): Node<"vec3"> =>
    textureBicubicLevel(texture(reflection.target.texture, texel), height).rgb;

  const drawnOut = texture(shapes.target.texture, texel).rgb;
  const crisp = mix(read(level), drawnOut, DRAWN_OUT)
    .mul(SHAPE_GAIN)
    .min(BRIGHTEST_CRISP);
  const lamps = read(float(LAMP_LEVEL)).sub(BRIGHTEST_CRISP).max(0);

  return texture(streaks.target.texture, texel).rgb.add(
    crisp
      .add(lamps.mul(LAMP_SHARE))
      .mul(roughness.div(MATT).saturate().oneMinus()),
  );
};

/** The floor: the light baked on it, and what stands over it reflected. */
export class FloorMaterial extends MeshBasicNodeMaterial {
  /**
   * @param floor The loaded floor, with its maps
   * @param lighting The hangar's light
   * @param reflections What it reflects, crisp and drawn out
   */
  constructor(floor: Mesh, lighting: Lighting, reflections: FloorReflections) {
    super();

    const { color, roughnessMap, normalMap } =
      floor.material as MeshStandardMaterial;
    const roughness = roughnessMap ? texture(roughnessMap).y : float(0.3);
    const waves = normalMap
      ? texture(normalMap).bias(float(WAVE_BLUR)).xy.mul(2).sub(1).mul(WAVES)
      : vec2(0, 0);
    const light = lighting.lightOn("Floor") ?? vec3(0);
    const mirrored = vec2(screenUV.x.oneMinus(), screenUV.y);

    this.colorNode = linearColor(color)
      .mul(light)
      .add(
        reflect(reflections, mirrored.add(bend(waves)), roughness)
          .mul(fresnel)
          .mul(lighting.floorOpenness()),
      );
  }
}
