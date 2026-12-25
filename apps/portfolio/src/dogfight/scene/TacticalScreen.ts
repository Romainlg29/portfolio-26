import {
  CanvasTexture,
  type Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { Combat } from "../combat/Combat";
import { PAGE_WIDTH, paintTactical } from "./paintTactical";

/** As often as a jet's own screens: more would not be seen. */
const SECONDS_BETWEEN_PICTURES = 0.125;
/** The day is bright, and so is the screen. */
const BRIGHTNESS = 1.5;

/** The cockpit's main screen, with the fight seen from above. */
export class TacticalScreen {
  protected readonly _texture: CanvasTexture;
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _material: MeshBasicMaterial;
  protected readonly _mesh: Mesh;
  protected readonly _before: Mesh["material"];
  protected readonly _height: number;
  protected _seconds = 0;

  constructor(mesh: Mesh, widthPixels: number) {
    const canvas = document.createElement("canvas");
    const size = new Vector3();

    mesh.geometry.computeBoundingBox();
    mesh.geometry.boundingBox!.getSize(size);
    this._height = (PAGE_WIDTH * Math.hypot(size.y, size.z)) / size.x;
    canvas.width = widthPixels;
    canvas.height = Math.round((widthPixels * this._height) / PAGE_WIDTH);
    this._context = canvas.getContext("2d", { alpha: false })!;
    this._context.scale(widthPixels / PAGE_WIDTH, widthPixels / PAGE_WIDTH);
    this._texture = new CanvasTexture(canvas);
    this._texture.colorSpace = SRGBColorSpace;
    // The screens' coordinates run down, as glTF's do
    this._texture.flipY = false;
    this._material = new MeshBasicMaterial({ map: this._texture, fog: false });
    this._material.color.setScalar(BRIGHTNESS);
    this._mesh = mesh;
    this._before = mesh.material;
    mesh.material = this._material;
  }

  /** Draws it again, now and then. */
  advance(combat: Combat, seconds: number): void {
    this._seconds -= seconds;
    if (this._seconds > 0) return;

    this._seconds = SECONDS_BETWEEN_PICTURES;
    paintTactical(this._context, combat, this._height);
    this._texture.needsUpdate = true;
  }

  dispose(): void {
    this._mesh.material = this._before;
    this._texture.dispose();
    this._material.dispose();
  }
}
