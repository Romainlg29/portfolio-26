import {
  CanvasTexture,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { screenGlow } from "@/scene/leaveLight";
import type { Visor } from "../hud/Scope";
import { hangBefore, ORDER, OVER_ALL } from "@/headset/overlay";

/** What a headset shows sharply: farther out nobody reads. */
const DEGREES = 58;
const SIDE = 860;
const PIXEL_RATIO = 1.5;
const PIXELS = SIDE * PIXEL_RATIO;
/** So far that both eyes see its marks on what they mark. */
const METERS = 80;
/** By day a display has to hold its own. */
const BRIGHTNESS = 1.6;

/** The head-up display as a visor: it goes with the head, its marks do not. */
export class VrVisor extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  readonly face: Visor;

  protected readonly _texture: CanvasTexture;

  constructor() {
    const canvas = document.createElement("canvas");

    canvas.width = PIXELS;
    canvas.height = PIXELS;

    const texture = new CanvasTexture(canvas);
    const side = 2 * METERS * Math.tan(MathUtils.degToRad(DEGREES / 2));

    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    super(
      new PlaneGeometry(side, side),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this.renderOrder = ORDER.visor;
    this.frustumCulled = false;
    this._texture = texture;
    this.face = {
      context: canvas.getContext("2d")!,
      side: SIDE,
      pixelRatio: PIXEL_RATIO,
      degrees: DEGREES,
    };
  }

  /**
   * Hangs before the eyes. What is painted later in the frame is shown in it.
   * @hot
   */
  follow(camera: PerspectiveCamera, inside: Object3D): void {
    hangBefore(this, camera, inside, METERS);
    // It is a screen as well, whatever it lets through
    this.material.color.setScalar(BRIGHTNESS * screenGlow.value);
    this._texture.needsUpdate = true;
  }

  override dispose(): void {
    this._texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}
