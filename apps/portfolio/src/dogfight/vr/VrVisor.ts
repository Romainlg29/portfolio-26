import {
  CanvasTexture,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
} from "three";
import { screenGlow } from "@/scene/leaveLight";
import type { Visor } from "../hud/Scope";
import type { Sheet } from "../hud/Sheet";
import { isTurnOfClouds } from "./turns";
import { hangBefore, ORDER, OVER_ALL } from "@/headset/overlay";

/** What a headset shows sharply: farther out nobody reads. */
const DEGREES = 58;
const SIDE = 860;
const PIXEL_RATIO = 1.5;
const PIXELS = SIDE * PIXEL_RATIO;
/** So far that both eyes see its marks on what they mark. */
export const FAR_METERS = 80;
/** While it is laid out it is within a hand's ray, and does not go with the head. */
export const STILL_METERS = 2;
/** By day a display has to hold its own. */
const BRIGHTNESS = 1.6;

/** The head-up display as a visor: it goes with the head, its marks do not. */
export class VrVisor extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  readonly face: Visor;
  readonly sideMeters: number;

  /** Whether it is painted in this frame */
  readonly isDue = (): boolean => this.visible && !isTurnOfClouds();
  protected readonly _texture: CanvasTexture;
  /** Where the eyes looked when it was painted last */
  protected readonly _looked = new Quaternion();

  /** @param sheet For what is taken off it */
  constructor(sheet?: Sheet) {
    const canvas = document.createElement("canvas");

    canvas.width = PIXELS;
    canvas.height = PIXELS;

    const texture = new CanvasTexture(canvas);
    const side = 2 * FAR_METERS * Math.tan(MathUtils.degToRad(DEGREES / 2));

    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    super(
      new PlaneGeometry(side, side),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this.renderOrder = ORDER.visor;
    this.frustumCulled = false;
    this._texture = texture;
    this.sideMeters = side;
    this.face = {
      context: canvas.getContext("2d")!,
      side: SIDE,
      pixelRatio: PIXEL_RATIO,
      degrees: DEGREES,
      sheet,
    };
  }

  /**
   * Hangs before the eyes. What is painted later in the frame is shown in it.
   * In a frame that it is not painted in, it hangs in the world as it did.
   * @param isStill Whether it stays before the seat, for the pilot to lay it out
   * @hot
   */
  follow(camera: PerspectiveCamera, isStill = false): void {
    if (this.isDue()) {
      camera.getWorldQuaternion(this._looked);
      this._texture.needsUpdate = true;
    }
    if (isStill) {
      this.position.set(0, 0, -STILL_METERS);
      this.quaternion.identity();
    } else hangBefore(this, camera, FAR_METERS, this._looked);
    this.scale.setScalar(isStill ? STILL_METERS / FAR_METERS : 1);
    // It is a screen as well, whatever it lets through
    this.material.color.setScalar(BRIGHTNESS * screenGlow.value);
  }

  override dispose(): void {
    this._texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}
