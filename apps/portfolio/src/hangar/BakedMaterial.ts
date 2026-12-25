import { type MeshStandardMaterial, type Texture, Vector2 } from "three";
import {
  cameraPosition,
  cameraWorldMatrix,
  cross,
  mix,
  normalMap,
  normalView,
  positionViewDirection,
  positionWorld,
  texture,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";
import { engineGlow, seenSide } from "./engineGlow";
import type { Lighting } from "./Lighting";

const DIELECTRIC_REFLECTANCE = 0.04;

/** A loaded material's paint, roughness, metalness and bumps, as nodes. */
const surfaceOf = (source: MeshStandardMaterial) => {
  const { map, roughnessMap, normalMap: bumps, normalScale } = source;
  const paint = linearColor(source.color);
  const surface = roughnessMap ? texture(roughnessMap) : vec4(1, 1, 1, 1);

  return {
    paint: map ? texture(map).rgb.mul(paint) : paint,
    roughness: surface.y.mul(uniform(source.roughness)),
    metalness: surface.z.mul(uniform(source.metalness)),
    normal: bumps
      ? (normalMap(
          texture(bumps),
          uniform(new Vector2(normalScale.x, normalScale.y)),
        ) as unknown as Node<"vec3">)
      : vec3(normalView),
  };
};

/**
 * How much a surface sends back at an angle and a roughness: Karis's fit of
 * the split sum's table, made for phones.
 */
const reflectanceOf = (
  facing: Node<"float">,
  base: Node<"vec3">,
  roughness: Node<"float">,
): Node<"vec3"> => {
  const fit = roughness
    .mul(vec4(-1, -0.0275, -0.572, 0.022))
    .add(vec4(1, 0.0425, 1.04, -0.04));
  const grazing = fit.x
    .mul(fit.x)
    .min(facing.mul(-9.28).exp2())
    .mul(fit.x)
    .add(fit.y);

  return base
    .mul(grazing.mul(-1.04).add(fit.z))
    .add(grazing.mul(1.04).add(fit.w));
};

/** Which way a wall faces: it has no normals, but its place tells. */
const wallFacing = (): Node<"vec3"> =>
  seenSide(
    cross(positionWorld.dFdx(), positionWorld.dFdy()).normalize(),
    cameraPosition.sub(positionWorld),
  );

/**
 * A material whose light is all baked: its paint by its lightmap, and one read
 * of the blurred hangar for its shine. No lamp is worked out for it.
 */
export class BakedMaterial extends MeshBasicNodeMaterial {
  /** What glows on it, such as a key's legend */
  readonly glowMap: Texture | null;

  /**
   * @param source The loaded material
   * @param lighting The hangar's light
   * @param hasShine Off for what is far or dull, which then costs two reads
   * @param isByTheGap Whether it is a door the day comes in beside
   */
  constructor(
    source: MeshStandardMaterial,
    lighting: Lighting,
    hasShine: boolean,
    isByTheGap = false,
  ) {
    super();
    this.name = source.name;
    this.side = source.side;
    this.glowMap = source.emissiveMap;

    const { paint, roughness, metalness, normal } = surfaceOf(source);
    const light = lighting.lightOn(source.name, isByTheGap) ?? vec3(0);
    const facing = hasShine
      ? normal.transformDirection(cameraWorldMatrix)
      : wallFacing();
    let output: Node<"vec3"> = paint
      .mul(light.add(engineGlow(facing)))
      .mul(metalness.oneMinus());

    if (this.glowMap) {
      output = output.add(
        texture(this.glowMap).rgb.mul(linearColor(source.emissive)),
      );
    }

    if (hasShine) {
      const direction = positionViewDirection
        .negate()
        .reflect(normal)
        .transformDirection(cameraWorldMatrix);
      const base = mix(vec3(DIELECTRIC_REFLECTANCE), paint, metalness);
      const headOn = normal.dot(positionViewDirection).saturate();

      output = output.add(
        lighting
          .shineFrom(direction, roughness)
          .mul(reflectanceOf(headOn, base, roughness))
          .mul(lighting.shareOfShine(source.name)),
      );
    }

    this.colorNode = output;
  }
}
