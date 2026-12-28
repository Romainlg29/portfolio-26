import type { VolumePass } from "@aeronautic/core";
import {
  CustomBlending,
  HalfFloatType,
  LinearSRGBColorSpace,
  Mesh,
  OneFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  type Texture,
} from "three";
import { positionGeometry, texture, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { WINDOW_LAYER } from "@/hangar/layout";
import { placeOverWindow } from "@/headset/pictureLens";
import { sizeForLamps } from "./lampSize";

/** After all that is seen through, and before the engines' flames. */
const DRAWN_LATE = 10;
const JET_MIDDLE = [0, 0, 0] as const;

const createOverlay = (picture: Texture): Mesh => {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  });
  const overlay = new Mesh(new PlaneGeometry(2, 2), material);

  material.name = "Lamps_Overlay";
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.fragmentNode = vec4(
    texture(picture, placeOverWindow(JET_MIDDLE)).rgb,
    0,
  );
  overlay.name = "Lamps_Overlay";
  overlay.frustumCulled = false;
  overlay.renderOrder = DRAWN_LATE;
  overlay.visible = false;
  overlay.layers.set(WINDOW_LAYER);

  return overlay;
};

/**
 * The lamps' light alone, kept as a picture and laid over the scene. Each beam
 * is a march through the air at every pixel of the window, and each glare may
 * cover it all: drawn with the scene they cost three times what it does, in
 * each frame, though nothing in them had changed. Here a frame reads one
 * texel for all of them, and they are only drawn when they look different.
 */
export class LampView {
  /** Where aeronautic draws its lights */
  readonly scene = new Scene();
  readonly target = new RenderTarget(1, 1, {
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
  });
  /** What lays them over the scene, for the window's camera only */
  readonly overlay = createOverlay(this.target.texture);

  /** How many times the floor's was drawn, when they last were */
  protected _reflectionCount = -1;
  protected _isSwitched = true;

  /**
   * The pass aeronautic's lights are given.
   * @param depth How far off what may hide them is, over the window
   */
  passBehind(depth: Texture): VolumePass {
    return {
      scene: this.scene,
      backdrop: { depth: texture(depth) },
    } as unknown as VolumePass;
  }

  /** Says that a lamp was switched, or is another. */
  touch(): void {
    this._isSwitched = true;
  }

  /**
   * Draws them if the camera, the jet, a switch or a knob has moved since.
   * @param reflectionCount How many times the floor's reflection has been
   * drawn, which is each time that something moved
   * @hot
   */
  update(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    reflectionCount: number,
  ): void {
    const isResized = sizeForLamps(renderer, this.target);

    if (
      !isResized &&
      !this._isSwitched &&
      this._reflectionCount === reflectionCount
    ) {
      return;
    }

    // aeronautic shows a beam that was switched on from the next frame, which
    // may never be asked for: it is dark, and there, until its lamp is read
    if (this._isSwitched) this._showAll();

    this._isSwitched = false;
    this._reflectionCount = reflectionCount;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.target.dispose();
    this.overlay.geometry.dispose();
    (this.overlay.material as MeshBasicNodeMaterial).dispose();
  }

  /** @hot */
  protected _showAll(): void {
    for (const lights of this.scene.children) {
      for (const mesh of lights.children) mesh.visible = true;
    }
  }
}
