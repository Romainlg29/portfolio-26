import { HalfFloatType, RenderTarget } from "three";
import { screenUV, texture, uniform, vec2, vec4 } from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  type NodeMaterial,
  QuadMesh,
  type WebGPURenderer,
} from "three/webgpu";
import { type PlanarReflection, REFLECTION_HEIGHT } from "./PlanarReflection";

const SAMPLES = 64;
/** Share of the window's height a lamp is drawn out over, both ways together. */
const LENGTH = 0.5;
/** Share of the window's width it spreads over. */
const WIDTH = 0.05;
/** So few texels cover that width, for the samples to leave no weave. */
const TEXELS_ACROSS = 3;
/** Sets each sample aside from the last, and no two alike. */
const GOLDEN = 0.618034;
/** Rows, as a share of the reflection's: they are too blurred to need more. */
const TEXELS_DOWN = 0.25;
/** From one sample to the next, as a share of the reflection's height. */
const STEP = LENGTH / REFLECTION_HEIGHT / SAMPLES;

/** A soft column of the reflection, the far samples counting for less. */
const drawOut = (
  reflection: PlanarReflection,
  level: Node<"float">,
): Node<"vec3"> => {
  let total: Node<"vec4"> = vec4(0);

  for (let i = 0; i < SAMPLES; i += 1) {
    const along = (i + 0.5) / SAMPLES - 0.5;
    const weight = Math.cos(along * Math.PI) ** 2;
    const across = (((i * GOLDEN) % 1) - 0.5) * WIDTH;
    const place = screenUV.add(vec2(across, along * SAMPLES * STEP));
    const { rgb } = texture(reflection.target.texture, place, level);

    total = total.add(vec4(rgb, 1).mul(weight));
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
  });

  protected readonly _reflection: PlanarReflection;
  /** Mipmaps up, for each sample to reach the next and leave no weave. */
  protected readonly _level = uniform(0);
  protected readonly _material: NodeMaterial = new MeshBasicNodeMaterial();
  protected readonly _quad: QuadMesh;

  constructor(reflection: PlanarReflection) {
    this._reflection = reflection;
    this._material.colorNode = drawOut(reflection, this._level);
    this._quad = new QuadMesh(this._material);
  }

  /**
   * Draws them again, after the reflection.
   * @hot
   */
  update(renderer: WebGPURenderer): void {
    const { width, height } = this._reflection.target;
    const rows = Math.max(1, Math.round(height * TEXELS_DOWN));

    if (this.target.width !== width || this.target.height !== rows) {
      this.target.setSize(width, rows);
      this._level.value = Math.max(
        0,
        Math.log2(height * STEP),
        Math.log2((width * WIDTH) / TEXELS_ACROSS),
      );
    }

    renderer.setRenderTarget(this.target);
    this._quad.render(renderer);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.target.dispose();
    this._material.dispose();
  }
}
