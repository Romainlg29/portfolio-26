import {
  FrontSide,
  InterpolationSamplingMode,
  InterpolationSamplingType,
  type MeshStandardMaterial,
  type Texture,
  Vector3,
} from "three";
import {
  attribute,
  normalLocal,
  normalMap,
  normalView,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";

/** How far the weapon bay's doors have turned out of the light, 0 to 1. */
export const bayOpening = uniform(0);

/** The light worked out on a part at load, whose colour and strength can turn. */
export type LampLight = Node<"vec3"> & { value: Vector3 };

/** The bay's lamps: small, and a little warm beside the hangar's strips. */
const bayLamps = uniform(new Vector3(0.9, 0.84, 0.76));
/** What comes into the open cockpit, none until then: see `openCockpit`. */
export const cockpitLight = uniform(new Vector3(0, 0, 0));

const COCKPIT_COLOR = new Vector3(0.86, 0.95, 1.05);

/**
 * Lets the light into the cockpit.
 * @param share Of it, 0 to 1
 * @hot
 */
export const openCockpit = (share: number): void => {
  cockpitLight.value.copy(COCKPIT_COLOR).multiplyScalar(share);
};

/**
 * Slopes of the skin's map that are only its compression, and the ones that
 * are all relief: a step of a byte is 0.008, and comes in blocks of 8 texels.
 */
const NOISE_SLOPE = 0.014;
const RELIEF_SLOPE = 0.045;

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

/** The skin's bumps, flat between its seams, where the map has only blocks. */
const seamsOf = (bumps: Texture): Node<"vec3"> => {
  const slopes = texture(bumps).xy.mul(2).sub(1);
  const share = smoothstep(NOISE_SLOPE, RELIEF_SLOPE, slopes.length());

  return vec3(slopes.mul(share).mul(0.5).add(0.5), 1);
};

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
   * @param isSkin Whether it is the airframe's paint, smooth between its seams
   * @param lamps The light worked out on its parts at load
   */
  constructor(
    source: MeshStandardMaterial,
    isSkin: boolean,
    lamps: LampLight = bayLamps,
  ) {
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
    this.aoNode = varying(surface.y.mul(surface.w.mul(bayOpening).oneMinus()));

    const lampLight = this.colorNode.mul(surface.z).mul(lamps);

    this.emissiveNode = emissiveMap
      ? texture(emissiveMap).rgb.mul(linearColor(emissive)).add(lampLight)
      : lampLight;

    if (!bumps) return;

    const normal = normalMap(
      isSkin ? seamsOf(bumps) : texture(bumps),
      vec2(normalScale.x, normalScale.y),
    ) as unknown as Node<"vec3">;

    this.normalNode = normal.add(edgeError()).normalize();
  }
}
