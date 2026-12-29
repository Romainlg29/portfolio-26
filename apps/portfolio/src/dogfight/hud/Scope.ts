import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import {
  type Arrangement,
  type Display,
  type Item,
  PLAIN,
} from "@/deck/arrangement";
import { homeOf } from "./layout";
import { colorOf, type Ink } from "./inks";
import type { Sheet } from "./Sheet";
import { placeItem } from "./placeItem";

export type Spot = { x: number; y: number; isAhead: boolean };

/** A part of the picture that belongs to one of the cockpit's screens. */
export type Box = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** Of a letter's size, how wide the display's letters are. */
const LETTER_WIDTH = 0.62;
/** A column of numbers is never pushed higher than this. */
const LEAST_BOX_Y = 120;
/** The height of a row of numbers. */
export const ROW_PIXELS = 19;

const EDGE = "rgba(3, 14, 8, 0.66)";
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
  /** For what the pilot has taken off it, and hung somewhere */
  readonly sheet?: Sheet;
};

const direction = new Vector3();
const toCamera = new Quaternion();
const eye = new Vector3();
const corner = new Vector3();
const cornerSpot: Spot = { x: 0, y: 0, isAhead: false };

/** What is drawn at `x` goes to `x * size + right`, and so for `y`. */
type Shift = { size: number; right: number; down: number };

const UNSHIFTED: Shift = { size: 1, right: 0, down: 0 };

/** A short line, from one end to the other. */
export type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

/** The canvas over the picture, and where in it a direction of the world is. */
export class Scope {
  /** Of the canvas, or of the sheet while an item goes there */
  context: CanvasRenderingContext2D;
  width = 0;
  height = 0;
  /** What a line and a letter grow by: a phone is held nearer */
  scale = 1;
  /** How the pilot has laid out what goes with the head */
  arrangement: Arrangement = PLAIN;

  protected readonly _isTouched = matchMedia("(pointer: coarse)").matches;
  protected readonly _visor: Visor | null;
  protected _focalPixels = 1;
  /** Where the cockpit's screens are on the picture, where no word goes */
  protected readonly _screens: Box[] = [];
  protected readonly _eye = new Vector3();
  protected _boxY: number | null = null;
  /** Of the item that is being drawn */
  protected _shift = UNSHIFTED;
  protected _isOverScreens = false;
  /** Whether what is drawn goes on the sheet */
  protected _isOff = false;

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

  /** Which of the pilot's arrangements it goes by. */
  get display(): Display {
    if (this._visor) return "worn";
    if (!this._isTouched) return "desk";

    return this.isOverThumbs ? "upright" : "sideways";
  }

  /**
   * Draws an item where the pilot has put it, and not at all if they hid it. What
   * is drawn need not know: it goes by the places that it was made for.
   * @param isAlways Also if it is hidden, for it to be found again
   */
  placed(item: Item, paint: () => void, isAlways = false): void {
    const { context, arrangement } = this;

    if (!isAlways && arrangement.items[item]?.isHidden === true) return;
    if (this.isHung(item)) {
      this._write(item, paint);

      return;
    }

    const { x, y, size, isMoved } = placeItem(item, this);
    const home = homeOf(item, this);
    const shift = { size, right: x - home.x * size, down: y - home.y * size };

    if (size === 1 && shift.right === 0 && shift.down === 0) {
      paint();

      return;
    }

    context.save();
    context.translate(shift.right, shift.down);
    context.scale(size, size);
    this._shift = shift;
    this._isOverScreens = isMoved;
    paint();
    this._shift = UNSHIFTED;
    this._isOverScreens = false;
    context.restore();
  }

  /** Whether the pilot has taken it off the display, and hung it somewhere. */
  isHung(item: Item): boolean {
    return (
      this._visor?.sheet !== undefined &&
      Boolean(this.arrangement.items[item]?.hung)
    );
  }

  /** Draws an item on the sheet in place of the display. */
  protected _write(item: Item, paint: () => void): void {
    const { context, _visor: visor } = this;
    const sheet = visor!.sheet!;

    // The light of the display is its light too
    sheet.context.globalAlpha = context.globalAlpha;
    this.context = sheet.context;
    this._isOverScreens = true;
    this._isOff = true;
    sheet.write(item, homeOf(item, this), this.scale, paint);
    this._isOff = false;
    this._isOverScreens = false;
    this.context = context;
  }

  /**
   * How far down the picture something is that an item draws at a height. One that
   * is off the display is under all of it, and in nothing's way.
   */
  downOf(y: number): number {
    if (this._isOff) return Infinity;

    return y * this._shift.size + this._shift.down;
  }

  /** How much larger than it was made for the item is that is being drawn. */
  get itemSize(): number {
    return this._shift.size;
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
    camera.getWorldPosition(this._eye);
    this._screens.length = 0;
    this._boxY = null;
    visor?.sheet?.wipe();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, clientWidth, clientHeight);
    context.lineCap = "round";
    context.lineJoin = "round";
  }

  /**
   * Takes in where a screen of the cockpit is.
   * @param corners Of the box round it, in the jet's frame
   * @param attitude Of the jet
   */
  keepClear(corners: readonly Vector3[], attitude: Quaternion): void {
    const box = {
      left: Infinity,
      top: Infinity,
      right: -Infinity,
      bottom: -Infinity,
    };

    eye.copy(this._eye);
    for (const point of corners) {
      corner.copy(point).applyQuaternion(attitude).sub(eye);

      const { x, y, isAhead } = this.spotOf(corner, cornerSpot);

      if (!isAhead) continue;

      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x);
      box.bottom = Math.max(box.bottom, y);
    }
    if (box.left <= box.right) this._screens.push(box);
  }

  /** Whether a screen of the cockpit is under a place of the picture. */
  isCovered(x: number, y: number): boolean {
    return this._isOnScreen({ left: x, right: x, top: y, bottom: y });
  }

  /** The same for a box, wherever the item goes that it is part of. */
  protected _isOnScreen({ left, right, top, bottom }: Box): boolean {
    const { size, right: across, down } = this._shift;

    return (
      !this._isOverScreens &&
      this._screens.some(
        (box) =>
          left * size + across <= box.right &&
          right * size + across >= box.left &&
          top * size + down <= box.bottom &&
          bottom * size + down >= box.top,
      )
    );
  }

  /** Whether the pilot has any of the cockpit's screens before their eyes. */
  get seesScreens(): boolean {
    return this._screens.some(
      (box) =>
        box.right > 0 &&
        box.left < this.width &&
        box.bottom > 0 &&
        box.top < this.height,
    );
  }

  /** How far down the picture is free of screens, between two sides. */
  floorUnder(left: number, right: number): number {
    const { size, right: across, down } = this._shift;
    let floor = this.height;

    if (this._isOverScreens) return Infinity;

    for (const box of this._screens) {
      if (
        box.right < left * size + across ||
        box.left > right * size + across ||
        box.bottom < 0
      ) {
        continue;
      }

      floor = Math.min(floor, box.top);
    }

    return (floor - down) / size;
  }

  /**
   * Lifts the columns of numbers until so many rows end over the screens. One that
   * the pilot has moved stays where it was put.
   * @param halfWidth From the middle to the columns' outer edges
   */
  fit(rows: number, halfWidth: number): void {
    this._boxY = null;
    if (this.isOverThumbs) return;

    const { spread, text } = this.arrangement;
    const floor = this.floorUnder(
      this.middleX - halfWidth * spread,
      this.middleX + halfWidth * spread,
    );
    const lowest = floor - (ROW_PIXELS * (rows + 0.5) + 6) * this.scale * text;

    this._boxY = Math.max(
      Math.min(this.boxY, lowest),
      LEAST_BOX_Y * this.scale,
    );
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

  /** How far from the middle of the picture an angle off the sight falls. */
  pixelsOff(radians: number): number {
    return Math.tan(radians) * this._focalPixels;
  }

  /** How far a direction of the world is from where the pilot looks. */
  radiansFromSight(towards: Vector3): number {
    direction.copy(towards).normalize().applyQuaternion(toCamera);

    return Math.acos(Math.min(Math.max(-direction.z, -1), 1));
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

  /** A phone's screen, where only what cannot wait is written */
  get isCompact(): boolean {
    return this._isTouched && Math.min(this.width, this.height) < 500;
  }

  /** Upright, thumbs are under the middle: the numbers go over it. */
  get isOverThumbs(): boolean {
    return this._isTouched && this.height > this.width;
  }

  /** The height of the boxes: under the mirrors, inside the canopy's frame. */
  get boxY(): number {
    return this._boxY ?? this.restingBoxY;
  }

  /** The same with no screen in the way. */
  get restingBoxY(): number {
    return this.middleY + (this.isOverThumbs ? 0 : this.height * 0.05);
  }

  /** The height of a row of numbers, counted from the boxes. */
  rowY(row: number): number {
    const step = this.isOverThumbs ? -1 : 1;

    return this.boxY + ROW_PIXELS * this.scale * (row + 0.5) * step;
  }

  /** Draws lines through points, each `x, y` after the other. */
  /** Paints with nothing falling on the rectangles, as `x, y, width, height` */
  outside(
    rects: readonly (readonly [number, number, number, number])[],
    paint: () => void,
  ): void {
    const { context, width, height } = this;

    context.save();
    context.beginPath();
    context.rect(0, 0, width, height);
    for (const rect of rects) context.rect(...rect);
    context.clip("evenodd");
    paint();
    context.restore();
  }

  line(points: readonly number[], ink: Ink = "green", thickness = 1.5): void {
    const { context } = this;

    context.beginPath();
    context.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) {
      context.lineTo(points[i]!, points[i + 1]!);
    }
    this._stroke(ink, thickness);
  }

  /** Draws round a shape, and fills it as strongly as it is asked to. */
  shape(
    corners: readonly (readonly [number, number])[],
    ink: Ink,
    { fill = 0, dashes = [] }: { fill?: number; dashes?: readonly number[] },
  ): void {
    const { context } = this;

    context.beginPath();
    for (const [x, y] of corners) context.lineTo(x, y);
    context.closePath();
    if (fill > 0) {
      const before = context.globalAlpha;

      context.globalAlpha = before * fill;
      context.fillStyle = colorOf(ink);
      context.fill();
      context.globalAlpha = before;
    }
    context.setLineDash([...dashes]);
    this._stroke(ink, 1.2);
    context.setLineDash([]);
  }

  /** Draws many short lines in one go. */
  strokes(
    segments: readonly Segment[],
    ink: Ink = "green",
    thickness = 1.5,
  ): void {
    const { context } = this;

    if (segments.length === 0) return;

    context.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
    }
    this._stroke(ink, thickness);
  }

  /** Runs some work whose lines and letters are only a share as strong. */
  faded(share: number, work: () => void): void {
    const { context } = this;

    context.globalAlpha = share;
    work();
    context.globalAlpha = 1;
  }

  /** Draws a circle, or a share of one from its top, clockwise. */
  ring(
    { x, y }: Pick<Spot, "x" | "y">,
    radius: number,
    ink: Ink = "green",
    { share = 1, thickness = 1.5 }: { share?: number; thickness?: number } = {},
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
    this._stroke(ink, thickness);
  }

  /** A dark edge first: a bright cloud would swallow the line. */
  protected _stroke(ink: Ink, thickness: number): void {
    const { context, scale } = this;

    context.strokeStyle = EDGE;
    context.lineWidth = (thickness + 2) * scale;
    context.stroke();
    context.strokeStyle = colorOf(ink);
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
      isUrgent = false,
    }: {
      size?: number;
      ink?: Ink;
      align?: CanvasTextAlign;
      /** Written even over a screen of the cockpit: nothing else is */
      isUrgent?: boolean;
    } = {},
  ): void {
    const { context } = this;
    const width = value.length * size * this.scale * LETTER_WIDTH;
    const half = (size * this.scale) / 2;
    const start =
      align === "center" ? x - width / 2 : align === "right" ? x - width : x;

    if (
      !isUrgent &&
      this._isOnScreen({
        left: start,
        right: start + width,
        top: y - half,
        bottom: y + half,
      })
    ) {
      return;
    }

    context.font = `${Math.round(size * this.scale)}px ${FONT}`;
    context.textAlign = align;
    context.textBaseline = "middle";
    context.strokeStyle = EDGE;
    context.lineWidth = 3.2 * this.scale;
    context.strokeText(value, x, y);
    context.fillStyle = colorOf(ink);
    context.fillText(value, x, y);
  }
}
