import {
  HalfFloatType,
  LinearSRGBColorSpace,
  PerspectiveCamera,
  RenderTarget,
  type Scene,
  Vector3,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { Pass } from "@/scene/rehearse";
import type { PlumeView } from "./PlumeView";
import { createPlumeTarget } from "./PlumeView";
import { shake } from "./shake";

const WIDTH_PIXELS = 512;
/** On its stand, behind the jet and out of the jets of gas. */
const PLACE = new Vector3(2.9, -0.15, 12.2);
const AIM = new Vector3(0.35, 0, 7.4);
const FOV_DEGREES = 30;
/** On its stand it feels them more than the visitor does. */
const TREMOR = 5;

/** The camera of the test bench, and what it sees. */
export class NozzleCamera {
  readonly picture: RenderTarget;
  readonly flames: RenderTarget;

  protected readonly _camera: PerspectiveCamera;

  constructor(aspect: number) {
    const height = Math.round(WIDTH_PIXELS / aspect);

    this._camera = new PerspectiveCamera(FOV_DEGREES, aspect, 0.1, 80);
    // As the canvas has them, for the scene's pipelines to do for it too
    this.picture = new RenderTarget(WIDTH_PIXELS, height, {
      type: HalfFloatType,
      colorSpace: LinearSRGBColorSpace,
      samples: 4,
    });
    this.flames = createPlumeTarget(WIDTH_PIXELS, height);
    this.aim(0, 0);
  }

  /** What draws it, for its pipelines to be made ahead. */
  passOf(scene: Scene): Pass {
    return { scene, camera: this._camera, target: this.picture };
  }

  /** The same for the plumes. */
  passOfPlumes({ scene }: PlumeView): Pass {
    return { scene, camera: this._camera, target: this.flames };
  }

  /**
   * Points it, trembling as its stand does.
   * @hot
   */
  aim(reheatShare: number, seconds: number): void {
    this._camera.position.copy(PLACE);
    this._camera.lookAt(AIM);
    for (let i = 0; i < TREMOR; i += 1) {
      shake(this._camera, reheatShare, seconds + i * 0.013);
    }
    this._camera.updateMatrixWorld();
  }

  /**
   * Takes the picture.
   * @hot
   */
  take(renderer: WebGPURenderer, scene: Scene, plumes: PlumeView): void {
    const { overlay } = plumes;
    const wasVisible = overlay.visible;

    // That one is laid out for the window
    overlay.visible = false;
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, this._camera);
    renderer.setRenderTarget(null);
    overlay.visible = wasVisible;
    plumes.drawFor(renderer, this._camera, this.flames);
  }

  dispose(): void {
    this.picture.dispose();
    this.flames.dispose();
  }
}
