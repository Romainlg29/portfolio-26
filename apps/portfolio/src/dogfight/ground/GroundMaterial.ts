import { type Texture, Vector2 } from "three";
import {
  cameraPosition,
  dot,
  float,
  Fn,
  materialReference,
  max,
  mix,
  normalize,
  output,
  positionWorld,
  smoothstep,
  sqrt,
  texture,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node, type NodeFrame } from "three/webgpu";
import { skyLight, sunDirection, sunLight, throughAir } from "../scene/air";
import { asWorn } from "../scene/sight";

/** What the sun gives to what faces it, as `AirLight` has it for the jets. */
const SUN_STRENGTH = 2.6;
const SKY_LIGHT = vec3(0.24, 0.36, 0.56);
/** Of the colours, which the air took some of on the way to space. */
const VIVIDNESS = 1.45;
const BRIGHTNESS = vec3(0.3, 0.6, 0.1);
/** The same rough ground at sizes that do not go into each other. */
const ROUGH = [
  { meters: 1130, slope: 0.35, stain: 0.35 },
  { meters: 173, slope: 0.5, stain: 0.55 },
] as const;
/** Farther than this the roughness is finer than a pixel. */
const ROUGH_WITHIN_METERS = 9000;

/** Where the eye is over the ground. */
export const eyePlace = uniform(new Vector2());

/** How a square's ground is lit, and what makes metres places on that. */
export type GroundShade = { texture: Texture; scale: number };

const shadeOf = ({ material }: NodeFrame): Texture =>
  (material as GroundMaterial).userData.shade as Texture;

const ownPicture = materialReference(
  "map",
  "texture",
) as unknown as Node<"vec4">;

const shadeScale = materialReference(
  "userData.shadeScale",
  "float",
) as unknown as Node<"float">;

/**
 * The light that falls on what stands or lies on the land.
 * @param shade Of its place: how much of the sun gets there, and how open it is
 */
export const landLight = (
  normal: Node<"vec3">,
  shade: Node<"vec4">,
): Node<"vec3"> => {
  const sun = max(dot(normal, sunDirection), 0).mul(shade.z);
  const sky = SKY_LIGHT.mul(skyLight)
    .mul(shade.w)
    .mul(normal.y.mul(0.4).add(0.6));

  return sunLight.mul(SUN_STRENGTH).mul(sun).add(sky);
};

/**
 * The ground's colour, by the sun and the sky, and seen through the air. The
 * tiles share it, so one shader does for all: it reads the picture and the shade
 * of the one that is being drawn.
 * @param shade Any of the shades, to build it with
 */
export const createGroundColor = (
  rock: Texture,
  shade: Texture,
): Node<"vec3"> =>
  Fn(() => {
    const place = positionWorld.xz.add(eyePlace).toVar();
    const seen = ownPicture.xyz.toVar();
    const ground = max(
      mix(vec3(dot(seen, BRIGHTNESS)), seen, VIVIDNESS),
      0.004,
    );
    const lit = texture(shade, place.mul(shadeScale).add(0.5))
      .onObjectUpdate(shadeOf)
      .toVar();
    const distance = positionWorld.sub(cameraPosition).length();
    const near = smoothstep(ROUGH_WITHIN_METERS, 0, distance).toVar();
    const lean = lit.xy.mul(2).sub(1).toVar();
    const up = sqrt(max(dot(lean, lean).oneMinus(), 0.05));
    const slopes = vec2(0).toVar();
    const stain = float(0).toVar();

    for (const { meters, slope, stain: share } of ROUGH) {
      const rough = texture(rock, place.div(meters)).xyz.mul(2).sub(1);

      slopes.addAssign(rough.xy.mul(slope));
      stain.addAssign(rough.z.mul(share));
    }

    const normal = normalize(
      vec3(lean.x, up, lean.y).add(
        vec3(slopes.x, 0, slopes.y).mul(near).mul(0.6),
      ),
    ).toVar();
    const light = landLight(normal, lit);

    return asWorn(throughAir(ground.mul(stain.mul(near).add(1)).mul(light)));
  })();

/** One tile's own ground: what differs is only what the shared nodes read. */
export class GroundMaterial extends MeshBasicNodeMaterial {
  constructor(color: Node<"vec3">, map: Texture, shade: GroundShade) {
    super({ fog: false, map });
    this.colorNode = color;
    this.outputNode = output;
    // Not on the material itself: a tile that goes takes all of its textures
    this.userData = { shade: shade.texture, shadeScale: shade.scale };
  }
}
