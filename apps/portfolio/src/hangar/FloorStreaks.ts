import { HalfFloatType, LinearSRGBColorSpace, RenderTarget } from "three";
import { screenUV, texture, uniform, vec2, vec4 } from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  type NodeMaterial,
  QuadMesh,
  type WebGPURenderer,
} from "three/webgpu";
import { type PlanarReflection, REFLECTION_HEIGHT } from "./PlanarReflection";
import { fireStrength } from "./tunnelFire";

/** How a reflection is drawn out. */
type Stretch = {
  samples: number;
  /** Share of the window's height it is drawn out over, both ways together */
  length: number;
  /** Share of the window's width it spreads over */
  width: number;
  /** The same for a fire's, as seen from straight above */
  fireWidth: number;
  /**
   * So few texels cover its width, for the samples to leave no weave: a small
   * lamp far away lights one alone, and each sample that meets it is a puff
   */
  texelsAcross: number;
  /** Rows, as a share of the reflection's: it is too blurred to need more */
  texelsDown: number;
  /** Whether lamps are left out of it, which have a streak of their own */
  hasNoLamps: boolean;
};

/** A lamp's: a soft column, half as high as the window. */
export const LAMP_STRETCH: Stretch = {
  samples: 64,
  length: 0.5,
  width: 0.05,
  fireWidth: 0.05,
  texelsAcross: 1.5,
  texelsDown: 0.25,
  hasNoLamps: false,
};
/** A leg's or the belly's: short, some five times as high as it is wide. */
export const SHAPE_STRETCH: Stretch = {
  samples: 16,
  length: 0.13,
  // So few samples are a chain, as wide as a texel: set aside, they are puffs
  width: 0.005,
  // A rough floor draws an image out by how flat it is seen: from above it is
  // as wide as it is high, and a fire's in columns has their sides as steps
  fireWidth: 0.08,
  texelsAcross: 0.7,
  texelsDown: 0.5,
  hasNoLamps: true,
};

/** Sets each sample aside from the last, and no two alike. */
const GOLDEN = 0.618034;
/** What shines more than this in the reflection is a lamp. */
const LAMP_LIGHT = 0.08;

/**
 * A reflection whose lamps shine no more than what they light. To fade them
 * out of it would leave their halo, as a ring.
 */
export const withoutLamps = (light: Node<"vec3">): Node<"vec3"> =>
  light.mul(light.y.div(LAMP_LIGHT).pow(2).add(1).inverseSqrt());

/** A soft column of the reflection, the far samples counting for less. */
const drawOut = (
  reflection: PlanarReflection,
  { samples, length, hasNoLamps }: Stretch,
  width: Node<"float">,
  level: Node<"float">,
): Node<"vec3"> => {
  let total: Node<"vec4"> = vec4(0);

  for (let i = 0; i < samples; i += 1) {
    const along = (i + 0.5) / samples - 0.5;
    const weight = Math.cos(along * Math.PI) ** 2;
    const across = ((i * GOLDEN) % 1) - 0.5;
    const place = screenUV.add(
      vec2(width.mul(across), (along * length) / REFLECTION_HEIGHT),
    );
    const { rgb } = texture(reflection.target.texture, place, level);

    total = total.add(
      vec4(hasNoLamps ? withoutLamps(rgb) : rgb, 1).mul(weight),
    );
  }

  return total.rgb.div(total.a);
};

/**
 * The reflection drawn out up and down, as a floor with a little water on it
 * does a lamp. It is blurred once for each reflection drawn, and not at every
 * pixel of the floor, which reads it once.
 */
export class FloorStreaks {
  readonly target = new RenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
    // As the lamps' and the flames' pictures have. Three knows a target by its
    // format alone: theirs, compiled while the floor was drawn, were made for
    // this one's colour space, and made again at the first lamp switched on
    colorSpace: LinearSRGBColorSpace,
  });

  protected readonly _reflection: PlanarReflection;
  protected readonly _stretch: Stretch;
  /** Mipmaps up, for each sample to reach the next and leave no weave. */
  protected readonly _level = uniform(0);
  protected readonly _width = uniform(0);
  protected readonly _material: NodeMaterial = new MeshBasicNodeMaterial();
  protected readonly _quad: QuadMesh;

  constructor(reflection: PlanarReflection, stretch: Stretch) {
    this._reflection = reflection;
    this._stretch = stretch;
    this._material.colorNode = drawOut(
      reflection,
      stretch,
      this._width,
      this._level,
    );
    this._quad = new QuadMesh(this._material);
  }

  /**
   * Draws them again, after the reflection.
   * @hot
   */
  update(renderer: WebGPURenderer): void {
    const { target: reflection, steepness } = this._reflection;
    const { width, height } = reflection;
    const { samples, length, texelsAcross, texelsDown } = this._stretch;
    const rows = Math.max(1, Math.round(height * texelsDown));
    const spread = this._spreadFrom(steepness);

    if (this.target.width !== width || this.target.height !== rows) {
      this.target.setSize(width, rows);
    }
    this._width.value = spread;
    this._level.value = Math.max(
      0,
      Math.log2((height * length) / REFLECTION_HEIGHT / samples),
      Math.log2((width * spread) / texelsAcross),
    );

    renderer.setRenderTarget(this.target);
    this._quad.render(renderer);
    renderer.setRenderTarget(null);
  }

  /** @hot */
  protected _spreadFrom(steepness: number): number {
    const { width, fireWidth } = this._stretch;
    const fireShare = Math.min(1, fireStrength.value) * steepness;

    return width + (fireWidth - width) * fireShare;
  }

  dispose(): void {
    this.target.dispose();
    this._material.dispose();
  }
}
