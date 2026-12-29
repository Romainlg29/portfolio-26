import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import type { BoardEntry } from "@/deck/board";
import { glowAsScreens, ORDER, OVER_ALL } from "./overlay";

const PIXELS = { width: 640, height: 512 } as const;
const WIDTH_METERS = 0.17;
const ROW_PIXELS = 62;
const PADDING = 26;
const FONTS = {
  name: '600 34px "B612", sans-serif',
  value: '400 34px "B612", sans-serif',
} as const;
const COLORS = {
  ground: "rgba(14, 18, 22, 0.86)",
  rim: "#7b868d",
  name: "#9dffb0",
  value: "#e8edf0",
} as const;

/** What a hand's buttons do now, on a card beside it. */
export class HintCard extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  protected _rows: readonly BoardEntry[] = [];

  constructor() {
    const canvas = document.createElement("canvas");

    canvas.width = PIXELS.width;
    canvas.height = PIXELS.height;

    const texture = new CanvasTexture(canvas);
    const height = (WIDTH_METERS * PIXELS.height) / PIXELS.width;

    texture.colorSpace = SRGBColorSpace;
    super(
      // It stands on its place, however many rows it has
      new PlaneGeometry(WIDTH_METERS, height).translate(0, height / 2, 0),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this._context = canvas.getContext("2d")!;
    this._texture = texture;
    this.renderOrder = ORDER.ray;
    this.frustumCulled = false;
    this.visible = false;
    glowAsScreens(this);
  }

  /** Writes other rows on it, each a button and what it does. */
  say(rows: readonly BoardEntry[]): void {
    if (rows === this._rows) return;

    this._rows = rows;
    this._paint();
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._texture.dispose();
  }

  protected _paint(): void {
    const { _context: context, _rows: rows } = this;
    const { width, height } = PIXELS;
    const tall = Math.min(height, rows.length * ROW_PIXELS + PADDING * 2);
    const top = height - tall;
    const pitch = (tall - PADDING * 2) / Math.max(rows.length, 1);

    context.clearRect(0, 0, width, height);
    if (rows.length > 0) {
      context.fillStyle = COLORS.ground;
      context.strokeStyle = COLORS.rim;
      context.lineWidth = 3;
      context.beginPath();
      context.roundRect(2, top + 2, width - 4, tall - 4, 22);
      context.fill();
      context.stroke();
      context.textBaseline = "middle";
    }
    for (const [index, { name, value }] of rows.entries()) {
      const y = top + PADDING + (index + 0.5) * pitch;

      context.textAlign = "left";
      context.font = FONTS.name;
      context.fillStyle = COLORS.name;
      context.fillText(value, PADDING, y, width * 0.4);
      context.textAlign = "right";
      context.font = FONTS.value;
      context.fillStyle = COLORS.value;
      context.fillText(name, width - PADDING, y, width * 0.5);
    }
    this._texture.needsUpdate = true;
  }
}
