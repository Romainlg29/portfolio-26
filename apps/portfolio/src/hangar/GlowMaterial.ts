import { AdditiveBlending, type MeshStandardMaterial } from "three";
import { float, texture } from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";

/**
 * Past this a lamp is white on screen, and its blur in the floor all edge.
 */
const BRIGHTEST = 8;

/**
 * What gives light rather than takes it: a lamp, or the haze round one, which
 * its texture's alpha shapes and which adds to what is behind it.
 */
export class GlowMaterial extends MeshBasicNodeMaterial {
  /**
   * @param source The loaded material, its emission the light it gives
   * @param share How much of it is on, 0 to 1
   */
  constructor(source: MeshStandardMaterial, share: Node<"float"> = float(1)) {
    super();
    this.name = source.name;

    const glow = linearColor(source.emissive)
      .mul(Math.min(source.emissiveIntensity, BRIGHTEST))
      .mul(share);

    if (!source.transparent || source.map === null) {
      this.colorNode = glow;

      return;
    }

    this.colorNode = glow.mul(texture(source.map).a);
    this.transparent = true;
    this.depthWrite = false;
    this.blending = AdditiveBlending;
  }
}
