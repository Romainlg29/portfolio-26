import type { VolumePass } from "@aeronautic/core";
import type { LightsHandle } from "@aeronautic/lights/react";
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
import { positionGeometry, screenUV, texture, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { WINDOW_LAYER } from "@/hangar/layout";
import { sizeForLamps } from "./lampSize";

/** After all that is seen through, and before the engines' flames. */
const DRAWN_LATE = 10;

/** What a picture of the lamps was drawn of: aeronautic makes each anew. */
type Drawn = {
  reflectionCount: number;
  switches: LightsHandle["switches"] | null;
  navigation: LightsHandle["navigation"] | null;
  airframe: LightsHandle["airframe"] | null;
};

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
  material.fragmentNode = vec4(texture(picture, screenUV).rgb, 0);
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

  protected readonly _drawn: Drawn = {
    reflectionCount: -1,
    switches: null,
    navigation: null,
    airframe: null,
  };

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

  /**
   * Draws them if the camera, the jet, a switch or a knob has moved since.
   * @param reflectionCount How many times the floor's reflection has been
   * drawn, which is each time that something moved
   * @hot
   */
  update(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    { switches, navigation, airframe }: LightsHandle,
    reflectionCount: number,
  ): void {
    const drawn = this._drawn;
    const isResized = sizeForLamps(renderer, this.target);
    const isSwitched =
      drawn.switches !== switches || drawn.airframe !== airframe;

    if (
      !isResized &&
      !isSwitched &&
      drawn.navigation === navigation &&
      drawn.reflectionCount === reflectionCount
    ) {
      return;
    }

    // aeronautic shows a beam that was switched on from the next frame, which
    // may never be asked for: it is dark, and there, until its lamp is read
    if (isSwitched) this._showAll();

    drawn.reflectionCount = reflectionCount;
    drawn.switches = switches;
    drawn.navigation = navigation;
    drawn.airframe = airframe;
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
