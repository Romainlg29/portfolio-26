import { type PerspectiveCamera, Quaternion, Vector3 } from "three";

/** The display's colours: a HUD's green, and the site's one red for harm. */
export const inks = {
  green: "#9dffb0",
  dim: "rgba(157, 255, 176, 0.75)",
  bright: "#ffffff",
  threat: "#ff5230",
} as const;

export type Ink = keyof typeof inks;

export type Spot = { x: number; y: number; isAhead: boolean };

const EDGE = "rgba(3, 14, 8, 0.62)";
const FONT = '"B612 Mono", monospace';
/** Nearer to the picture's plane than this, a direction has no place on it. */
const LEAST_DEPTH = 0.02;

/** A canvas that is no part of the page, but hangs before the eyes. */
export type Visor = {
  readonly context: CanvasRenderingContext2D;
  /** Its width and height, in the units that are drawn in */
  readonly side: number;
  /** Its canvas's pixels for each of them: it is never made another size */
  readonly pixelRatio: number;
  /** How much of the sight it takes up, from edge to edge */
  readonly degrees: number;
};

const direction = new Vector3();
const toCamera = new Quaternion();

/** The canvas over the picture, and where in it a direction of the world is. */
export class Scope {
  readonly context: CanvasRenderingContext2D;
  width = 0;
  height = 0;
  /** What a line and a letter grow by: a phone is held nearer */
  scale = 1;

  protected readonly _isTouched = matchMedia("(pointer: coarse)").matches;
  protected readonly _visor: Visor | null;
  protected _focalPixels = 1;

  /** @param visor What the canvas is part of, if it is not laid out in the page */
  constructor(context: CanvasRenderingContext2D, visor: Visor | null = null) {
    this.context = context;
    this._visor = visor;
  }

  get middleX(): number {
    return this.width / 2;
  }

  get middleY(): number {
    return this.height / 2;
  }

  /** Wipes the canvas, and takes the camera as it stands. */
  begin(camera: PerspectiveCamera, pixelRatio: number): void {
    const { context, _visor: visor } = this;
    const ratio = visor?.pixelRatio ?? pixelRatio;
    const clientWidth = visor?.side ?? context.canvas.clientWidth;
    const clientHeight = visor?.side ?? context.canvas.clientHeight;
    const width = Math.round(clientWidth * ratio);
    const height = Math.round(clientHeight * ratio);

    if (context.canvas.width !== width || context.canvas.height !== height) {
      context.canvas.width = width;
      context.canvas.height = height;
    }

    this.width = clientWidth;
    this.height = clientHeight;
    this.scale = Math.min(Math.max(clientHeight / 760, 0.8), 1.25);
    this._focalPixels =
      clientHeight /
      2 /
      Math.tan(((visor?.degrees ?? camera.fov) * Math.PI) / 360);
    camera.getWorldQuaternion(toCamera).invert();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, clientWidth, clientHeight);
    context.lineCap = "round";
    context.lineJoin = "round";
  }

  /**
   * Where a direction of the world is on the picture. One that is behind is
   * given on the side to turn to.
   */
  spotOf(towards: Vector3, spot: Spot): Spot {
    direction.copy(towards).normalize().applyQuaternion(toCamera);

    const depth = -direction.z;

    spot.isAhead = depth > LEAST_DEPTH;
    if (spot.isAhead) {
      spot.x = this.middleX + (direction.x / depth) * this._focalPixels;
      spot.y = this.middleY - (direction.y / depth) * this._focalPixels;
    } else {
      const aside = Math.hypot(direction.x, direction.y) || 1;
      const far = this.width + this.height;

      spot.x = this.middleX + (direction.x / aside) * far;
      spot.y = this.middleY - (direction.y / aside) * far;
    }

    return spot;
  }

  isOnPicture({ x, y, isAhead }: Spot, margin = 0): boolean {
    return (
      isAhead &&
      x > margin &&
      y > margin &&
      x < this.width - margin &&
      y < this.height - margin
    );
  }

  /** Upright, thumbs are under the middle: the numbers go over it. */
  protected get _isOverThumbs(): boolean {
    return this._isTouched && this.height > this.width;
  }

  /** The height of the boxes: under the mirrors, inside the canopy's frame. */
  get boxY(): number {
    return this.middleY + (this._isOverThumbs ? 0 : this.height * 0.05);
  }

  /** The height of a row of numbers, counted from the boxes. */
  rowY(row: number): number {
    const step = this._isOverThumbs ? -1 : 1;

    return this.boxY + 19 * this.scale * (row + 0.5) * step;
  }

  /** Draws lines through points, each `x, y` after the other. */
  line(points: readonly number[], ink: Ink = "green", thickness = 1.5): void {
    const { context } = this;

    context.beginPath();
    context.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) {
      context.lineTo(points[i]!, points[i + 1]!);
    }
    this._stroke(ink, thickness);
  }

  /** Draws a circle, or a share of one from its top, clockwise. */
  ring(
    { x, y }: Pick<Spot, "x" | "y">,
    radius: number,
    ink: Ink = "green",
    share = 1,
  ): void {
    const { context } = this;

    context.beginPath();
    context.arc(
      x,
      y,
      radius * this.scale,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * share,
    );
    this._stroke(ink, 1.5);
  }

  box(x: number, y: number, width: number, height: number): void {
    this.context.beginPath();
    this.context.rect(x, y, width, height);
    this._stroke("green", 1.5);
  }

  /** A dark edge first: a bright cloud would swallow the line. */
  protected _stroke(ink: Ink, thickness: number): void {
    const { context, scale } = this;

    context.strokeStyle = EDGE;
    context.lineWidth = (thickness + 2) * scale;
    context.stroke();
    context.strokeStyle = inks[ink];
    context.lineWidth = thickness * scale;
    context.stroke();
  }

  text(
    value: string,
    { x, y }: Pick<Spot, "x" | "y">,
    {
      size = 14,
      ink = "green",
      align = "left",
    }: { size?: number; ink?: Ink; align?: CanvasTextAlign } = {},
  ): void {
    const { context } = this;

    context.font = `${Math.round(size * this.scale)}px ${FONT}`;
    context.textAlign = align;
    context.textBaseline = "middle";
    context.strokeStyle = EDGE;
    context.lineWidth = 3.2 * this.scale;
    context.strokeText(value, x, y);
    context.fillStyle = inks[ink];
    context.fillText(value, x, y);
  }
}
