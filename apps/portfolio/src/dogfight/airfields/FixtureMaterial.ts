import {
  attribute,
  float,
  Fn,
  modelNormalMatrix,
  modelWorldMatrix,
  normalGeometry,
  texture,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  eyePlace,
  type GroundShade,
  landLight,
} from "../ground/GroundMaterial";
import { sunLight, throughAir } from "../scene/air";
import { asWorn } from "../scene/sight";

/** What the pale ground throws back at what stands on it. */
const FROM_GROUND = vec3(0.26, 0.24, 0.2);

/** What stands about an airfield: each corner has its colour, and is lit as houses are. */
export class FixtureMaterial extends MeshBasicNodeMaterial {
  /** @param shade How all of the island is lit */
  constructor({ texture: map, scale }: GroundShade) {
    super({ fog: false });

    const lit = Fn(() => {
      const normal = modelNormalMatrix.mul(normalGeometry).normalize();
      const middle = modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xz.add(eyePlace);
      const shade = texture(map, middle.mul(scale).add(0.5)).level(float(0));
      const thrownBack = sunLight
        .mul(FROM_GROUND)
        .mul(shade.z)
        .mul(normal.y.oneMinus().mul(0.5));

      return attribute<"vec3">("color", "vec3").mul(
        landLight(normal, shade).add(thrownBack),
      );
    })();

    this.colorNode = asWorn(throughAir(varying(lit)));
  }
}
