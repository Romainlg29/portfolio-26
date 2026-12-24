import type { MeshStandardMaterial } from "three";
import { attribute, texture, uniform, vec4 } from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";

/** Dark enough to hide that there is no cockpit drawn behind it. */
const SHUT_OPACITY = 0.985;

/** Whether a loaded material is one of these. */
export const isSheer = ({
  transparent,
  alphaTest,
}: MeshStandardMaterial): boolean => transparent || alphaTest > 0;

/** What is seen through: the canopy's glass, and soot. */
export class SheerMaterial extends MeshStandardNodeMaterial {
  protected readonly _cover: { value: number };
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
    this.colorNode = source.vertexColors
      ? paint.mul(attribute<"vec4">("color", "vec4").rgb)
      : paint;
    this.opacityNode = film.a.mul(cover);
  }

  /** Black from outside while the cockpit is not drawn, and glass again. */
  hideInside(isHidden: boolean): void {
    this._cover.value = isHidden ? SHUT_OPACITY : this._openOpacity;
  }
}
