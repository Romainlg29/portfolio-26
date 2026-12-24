import type { Mesh, MeshStandardMaterial } from "three";
import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  dot,
  float,
  interleavedGradientNoise,
  positionViewDirection,
  screenCoordinate,
  screenUV,
  texture,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";
import type { Lighting } from "./Lighting";
import type { PlanarReflection } from "./PlanarReflection";

/** Mipmaps up for each unit of roughness, for the blur across. */
const BLUR = 18;
const BLURRIEST_LEVEL = 5;
/** Shares of the window up and down for each unit of roughness. */
const STRETCH = 2;
/** How much of the floor's waves is kept, and how much finer ones are not. */
const WAVES = 0.25;
const WAVE_BLUR = 2;
/** Of the light met head on: concrete under a coat of resin. */
const FACING_REFLECTANCE = 0.045;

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
 * The reflection, blurred: its mipmaps blur it round, and samples up and down
 * draw it out towards the visitor, as a wet floor does a lamp. The noise turns
 * the gaps between samples into grain, and the far samples count for less so
 * that a lamp fades out.
 */
const blur = (
  reflection: PlanarReflection,
  center: Node<"vec2">,
  roughness: Node<"float">,
  samples: number,
): Node<"vec3"> => {
  const level = roughness.mul(BLUR).min(BLURRIEST_LEVEL);
  const noise = interleavedGradientNoise(screenCoordinate.xy);
  let total: Node<"vec4"> = vec4(0);

  for (let i = 0; i < samples; i += 1) {
    const along = noise.add(i).div(samples).sub(0.5);
    const weight = along.mul(Math.PI).cos();
    const place = center.add(vec2(0, along.mul(roughness).mul(STRETCH)));
    const { rgb } = texture(reflection.target.texture, place, level);

    total = total.add(vec4(rgb, 1).mul(weight));
  }

  return total.rgb.div(total.a);
};

/** The floor: the light baked on it, and what stands over it reflected. */
export class FloorMaterial extends MeshBasicNodeMaterial {
  /**
   * @param floor The loaded floor, with its maps
   * @param lighting The hangar's light
   * @param reflection What it reflects
   * @param samples How many times a pixel reads the reflection
   */
  constructor(
    floor: Mesh,
    lighting: Lighting,
    reflection: PlanarReflection,
    samples: number,
  ) {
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
        blur(reflection, mirrored.add(bend(waves)), roughness, samples).mul(
          fresnel,
        ),
      );
  }
}
