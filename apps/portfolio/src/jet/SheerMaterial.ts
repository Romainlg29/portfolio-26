import {
  CustomBlending,
  type MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
} from "three";
import {
  attribute,
  normalView,
  positionViewDirection,
  texture,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";

/** Whether a loaded material is one of these. */
export const isSheer = ({
  transparent,
  alphaTest,
}: MeshStandardMaterial): boolean => transparent || alphaTest > 0;

/** What is seen through: the canopy's glass, and soot. */
export class SheerMaterial extends MeshStandardNodeMaterial {
  protected readonly _cover: { value: number };
  protected readonly _sheen = uniform(0);
  protected readonly _openOpacity: number;

  constructor(source: MeshStandardMaterial) {
    super();

    const { map, opacity, roughness, metalness, side } = source;
    const cover = uniform(opacity);
    const film = map ? texture(map) : vec4(1);
    const paint = film.rgb.mul(linearColor(source.color));

    this._cover = cover;
    this._openOpacity = opacity;
    this.name = source.name;
    this.side = side;
    this.roughness = roughness;
    this.metalness = metalness;
    this.transparent = true;
    this.depthWrite = false;
    this.opacityNode = film.a.mul(cover);

    if (map) {
      this.colorNode = source.vertexColors
        ? paint.mul(attribute<"vec4">("color", "vec4").rgb)
        : paint;

      return;
    }

    // Clear glass still gleams: only what is seen through it is held back
    this.colorNode = paint.mul(cover);
    this.emissiveNode = vec3(this._sheen).mul(
      normalView.dot(positionViewDirection).saturate().oneMinus().pow(2),
    );
    this.blending = CustomBlending;
    this.blendSrc = OneFactor;
    this.blendDst = OneMinusSrcAlphaFactor;
  }

  /**
   * Sets how the glass is seen.
   * @param share How much it hides of what is behind it: as it was made, or more
   * @param sheen The light its dust catches, where it turns from the eye
   */
  cover(share = this._openOpacity, sheen = 0): void {
    this._cover.value = share;
    this._sheen.value = sheen;
  }
}
