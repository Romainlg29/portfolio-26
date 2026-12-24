import {
  FrontSide,
  InterpolationSamplingMode,
  InterpolationSamplingType,
  type MeshStandardMaterial,
  type Texture,
} from "three";
import {
  attribute,
  normalLocal,
  normalMap,
  normalView,
  positionLocal,
  positionView,
  smoothstep,
  texture,
  transformNormalToView,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";

/** Across the grain's tile, in metres. */
const GRAIN_METERS = 0.4;
/** The map is stored this much steeper than the paint is, to fill its bytes. */
const GRAIN_STEEPNESS = 1 / 9;
/** How far the grain is seen from, and where it has gone, in metres. */
const GRAIN_NEAR = 4;
const GRAIN_FAR = 14;

/** The grain's slopes on a plane of the model, from its place in metres. */
const slopesAt = (grain: Texture, place: Node<"vec2">): Node<"vec2"> =>
  texture(grain, place.div(GRAIN_METERS)).rg.sub(0.5);

/**
 * The paint's grain, laid on from above and from the side, as its texture
 * coordinates are not in metres, and gone before it would shimmer.
 */
const grainOf = (grain: Texture): Node<"vec3"> => {
  const facing = normalLocal.abs();
  const above = facing.y.div(facing.x.add(facing.y).add(facing.z));
  const level = slopesAt(grain, positionLocal.xz).mul(above);
  const upright = slopesAt(grain, positionLocal.zy).mul(above.oneMinus());
  const share = smoothstep(GRAIN_FAR, GRAIN_NEAR, positionView.z.negate());

  return transformNormalToView(
    vec3(level.x, upright.y, level.y.add(upright.x)),
  ).mul(share.mul(2 * GRAIN_STEEPNESS));
};

/**
 * How far a point's normal is from the one inside its triangle: at an edge it
 * is read just outside, where it can turn past the eye and gleam as a dash.
 */
const edgeError = (): Node<"vec3"> =>
  varying(transformNormalToView(normalLocal))
    .setInterpolation(
      InterpolationSamplingType.PERSPECTIVE,
      InterpolationSamplingMode.CENTROID,
    )
    .normalize()
    .sub(normalView);

/** The same for every finish that can be drawn at once: what it reads. */
export const finishKey = (material: MeshStandardMaterial): string =>
  [
    material.map?.uuid,
    material.roughnessMap?.uuid,
    material.normalMap?.uuid,
    material.normalScale.x,
    material.emissiveMap?.uuid,
    material.emissive.getHex(),
    material.side === FrontSide,
  ].join(" ");

/**
 * Every finish of the jet that reads the same textures, as one material: the
 * colour, roughness, metalness and occlusion come with each point, so a strut, its bolts
 * and its hoses are one draw. See `joinGeometry` for the attributes.
 */
export class JetMaterial extends MeshStandardNodeMaterial {
  /**
   * @param source A loaded material, one of those it stands for
   * @param grain Fine bumps over its own, or null
   */
  constructor(source: MeshStandardMaterial, grain: Texture | null) {
    super();
    this.name = source.name;
    this.side = source.side;

    const paint = attribute<"vec4">("paint", "vec4");
    const { map, roughnessMap, normalMap: bumps, normalScale } = source;
    const { emissive, emissiveMap } = source;
    const color = paint.rgb.mul(paint.rgb);
    const surface = attribute<"vec4">("surface", "vec4");
    const relief = roughnessMap ? texture(roughnessMap) : null;

    this.colorNode = map ? texture(map).rgb.mul(color) : color;
    this.roughnessNode = relief ? relief.y.mul(paint.a) : paint.a;
    this.metalnessNode = relief ? relief.z.mul(surface.x) : surface.x;
    this.aoNode = surface.y;

    if (emissiveMap) {
      this.emissiveNode = texture(emissiveMap).rgb.mul(linearColor(emissive));
    }

    if (!bumps) return;

    const normal = normalMap(
      texture(bumps),
      vec2(normalScale.x, normalScale.y),
    ) as unknown as Node<"vec3">;

    this.normalNode = (grain ? normal.add(grainOf(grain)) : normal)
      .add(edgeError())
      .normalize();
  }
}
