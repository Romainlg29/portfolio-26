import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { glowAsScreens, OVER_ALL } from "./overlay";

const PIXELS = { width: 1024, height: 128 };
const FONT = '600 60px "B612", sans-serif';
const PADDING = 44;
const RIM = 4;
const LOOKS = {
  rest: { ground: "rgba(14, 18, 22, 0.88)", ink: "#e8edf0", rim: "#7b868d" },
  lit: { ground: "#e8edf0", ink: "#080b0e", rim: "#e8edf0" },
} as const;
/** After the hands' rays. */
const DRAWN_LAST = 1005;

/** A few words on a small plate, as wide as they are. */
export class Plate extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  protected _words = "";
  protected _isLit = false;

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

  /** Writes on it, if it says something else now, or is lit. */
  say(words: string, isLit = false): void {
    if (words === this._words && isLit === this._isLit) return;

    this._words = words;
    this._isLit = isLit;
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
    const { ground, ink, rim } = this._isLit ? LOOKS.lit : LOOKS.rest;

    context.clearRect(0, 0, width, height);
    context.font = FONT;

    const across = Math.min(
      width,
      context.measureText(words).width + PADDING * 2,
    );

    context.fillStyle = ground;
    context.beginPath();
    context.roundRect(
      (width - across) / 2 + RIM,
      RIM,
      across - RIM * 2,
      height - RIM * 2,
      20,
    );
    context.fill();
    context.lineWidth = RIM;
    context.strokeStyle = rim;
    context.stroke();
    context.fillStyle = ink;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(words, width / 2, height / 2 + 4, width - PADDING);
    this._texture.needsUpdate = true;
  }
}
