import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { GLASS_INK, glassFont, paintGlass, paintRim } from "./glass";
import { glowAsScreens, OVER_ALL } from "./overlay";

const PIXELS = { width: 1024, height: 128 };
const FONT = glassFont(58);
const PADDING = 52;
const RIM = 4;
/** After the hands' rays. */
const DRAWN_LAST = 1005;

/** A few words on a small plate, as wide as they are. */
export class Plate extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  protected _words = "";

  /** @param heightMeters Its own, at a scale of 1 */
  constructor(heightMeters: number) {
    const canvas = document.createElement("canvas");

    canvas.width = PIXELS.width;
    canvas.height = PIXELS.height;

    const texture = new CanvasTexture(canvas);
    const width = (heightMeters * PIXELS.width) / PIXELS.height;

    texture.colorSpace = SRGBColorSpace;
    super(
      new PlaneGeometry(width, heightMeters),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this._context = canvas.getContext("2d")!;
    this._texture = texture;
    this.renderOrder = DRAWN_LAST;
    this.frustumCulled = false;
    this.visible = false;
    glowAsScreens(this);
  }

  /** Writes on it, if it says something else now. */
  say(words: string): void {
    if (words === this._words) return;

    this._words = words;
    this._paint();
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._texture.dispose();
  }

  protected _paint(): void {
    const { _context: context, _words: words } = this;
    const { width, height } = PIXELS;

    context.clearRect(0, 0, width, height);
    context.font = FONT;

    const across = Math.min(
      width,
      context.measureText(words).width + PADDING * 2,
    );

    const box = { x: (width - across) / 2, y: 0, width: across, height };

    paintGlass(context, box, height);
    paintRim(context, box, height, RIM);
    context.fillStyle = GLASS_INK.bright;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(words, width / 2, height / 2 + 4, width - PADDING);
    this._texture.needsUpdate = true;
  }
}
