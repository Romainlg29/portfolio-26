import type { Texture } from "three";
import {
  cameraPosition,
  dot,
  float,
  Fn,
  max,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  smoothstep,
  sqrt,
  texture,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { sunDirection, sunLight, throughAir } from "../scene/air";
import { type HeightSquare, halfMetersOf } from "./heights";
import { shadeScaleOf } from "./shade";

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

export type GroundTextures = { color: Texture; shade: Texture; rock: Texture };

/** The ground, lit by the sun and the sky, and seen through the air. */
export class GroundMaterial extends MeshBasicNodeMaterial {
  constructor(square: HeightSquare, { color, shade, rock }: GroundTextures) {
    super({ fog: false });

    const place = varying(positionLocal.xz);
    const { scale, offset } = shadeScaleOf(square);

    this.colorNode = Fn(() => {
      const seen = texture(
        color,
        place.div(2 * halfMetersOf(square)).add(0.5),
      ).xyz.toVar();
      const ground = max(
        mix(vec3(dot(seen, BRIGHTNESS)), seen, VIVIDNESS),
        0.004,
      );
      const lit = texture(shade, place.mul(scale).add(offset)).toVar();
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
      const sun = max(dot(normal, sunDirection), 0).mul(lit.z);
      const sky = SKY_LIGHT.mul(lit.w).mul(normal.y.mul(0.4).add(0.6));
      const light = sunLight.mul(SUN_STRENGTH).mul(sun).add(sky);

      return throughAir(ground.mul(stain.mul(near).add(1)).mul(light));
    })();
  }
}
