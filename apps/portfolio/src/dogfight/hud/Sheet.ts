import type { Item } from "@/deck/arrangement";
import { EXTENTS } from "./layout";
import type { Box } from "./Scope";

/** Of its canvas, in the units that the display is drawn in. */
export const SHEET = { width: 530, height: 420, pixelRatio: 2 } as const;
/** Round each item, for the edges of its lines */
const MARGIN = 6;

/** Where each item is written on the sheet: the upper left corner. */
const CORNERS: Readonly<Record<Item, readonly [x: number, y: number]>> = {
  hints: [0, 0],
  heading: [0, 160],
  weapons: [370, 160],
  speed: [0, 248],
  cautions: [118, 248],
  altitude: [238, 248],
  damage: [340, 288],
  warnings: [118, 348],
  clock: [416, 288],
};

/** A lesson has more to say than there is room for on the display. */
const HINTS_BOTTOM = 178;

/** What an item takes up round its home, at a scale of 1. */
export const roomOf = (item: Item): Box => {
  const { left, right, top, bottom } = EXTENTS[item];

  return {
    left: left - MARGIN,
    right: right + MARGIN,
    top: top - MARGIN,
    bottom: (item === "hints" ? HINTS_BOTTOM : bottom) + MARGIN,
  };
};

/** The same, where it is on the sheet. */
export const slotOf = (item: Item): Box => {
  const { left, right, top, bottom } = roomOf(item);
  const [x, y] = CORNERS[item];

  return { left: x, right: x + right - left, top: y, bottom: y + bottom - top };
};

type Place = { x: number; y: number };

/**
 * What a hand has taken off the display is written on: each item has a part of it,
 * which is shown where it hangs (`HungItems`).
 */
export class Sheet {
  readonly context: CanvasRenderingContext2D;
  /** What is written on it now */
  readonly written = new Set<Item>();
  /** Whether it is written anew in this frame, or stays as it is */
  isDue = true;

  constructor(context: CanvasRenderingContext2D) {
    this.context = context;
    context.canvas.width = SHEET.width * SHEET.pixelRatio;
    context.canvas.height = SHEET.height * SHEET.pixelRatio;
  }

  /** Wipes it, if anything was on it. */
  wipe(): void {
    const { context, written } = this;
    const { width, height, pixelRatio } = SHEET;

    if (!this.isDue || written.size === 0) return;

    written.clear();
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
  }

  /**
   * Has an item drawn in its part.
   * @param home The point of the display that it is drawn from
   * @param scale What the display is drawn larger by
   */
  write(item: Item, home: Place, scale: number, paint: () => void): void {
    if (!this.isDue) return;

    const { context } = this;
    const { pixelRatio } = SHEET;
    const { left, right, top, bottom } = slotOf(item);
    const room = roomOf(item);

    this.written.add(item);
    context.save();
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.beginPath();
    context.rect(left, top, right - left, bottom - top);
    context.clip();
    context.translate(left - room.left, top - room.top);
    context.scale(1 / scale, 1 / scale);
    context.translate(-home.x, -home.y);
    context.lineCap = "round";
    context.lineJoin = "round";
    paint();
    context.restore();
  }
}
