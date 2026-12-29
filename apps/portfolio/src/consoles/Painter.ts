import { CONSOLE_WIDTH, type Region, type Slide } from "./regions";
import { type Shade, shades } from "./theme";

type TextOptions = {
  size?: number;
  shade?: Shade;
  /** Space between letters, in units */
  tracking?: number;
  align?: "left" | "right" | "center";
  isMono?: boolean;
};

export type Box = { x: number; y: number; width: number; height: number };

/** What a page can read of the console it is drawn on. */
export type ConsoleView = {
  /** The region under the pointer, or the one the arrow keys are on */
  readonly activeId: string | null;
  /** What has been typed, after the prompt */
  readonly query: string;
};

/**
 * Draws a console's page on a canvas, in units of its own, and keeps the
 * places that can be pressed.
 */
export class Painter {
  readonly regions: Region[] = [];
  /** In its units. A screen of the scene has as many as any other */
  readonly width: number;
  height = 0;
  /** Whether the page read the clock: it is another picture in a moment */
  isMoving = false;
  view: ConsoleView = { activeId: null, query: "" };

  readonly context: CanvasRenderingContext2D;
  protected _offset = 0;

  constructor(context: CanvasRenderingContext2D, width = CONSOLE_WIDTH) {
    this.context = context;
    this.width = width;
  }

  /**
   * Starts a page: its units, a black screen and no region.
   * @param part All that is to change of the picture, or null for all of it
   */
  begin(height: number, view: ConsoleView, part: Box | null = null): void {
    const { context } = this;
    const scale = context.canvas.width / this.width;

    this.height = height;
    this.view = view;
    this.isMoving = false;
    this.regions.length = 0;
    this._offset = 0;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.save();
    if (part) {
      context.beginPath();
      context.rect(part.x, part.y, part.width, part.height);
      context.clip();
    }
    this.fillBox({ x: 0, y: 0, width: this.width, height }, "screen");
  }

  /**
   * The time, for a picture that moves by itself. All of them take it from
   * here, as this is what has their page drawn again.
   */
  readSeconds(): number {
    this.isMoving = true;

    return performance.now() / 1000;
  }

  /** Ends the page that was begun. */
  end(): void {
    this.context.restore();
  }

  /** Draws inside a box, moved up by `scroll` units. */
  scrolled(box: Box, scroll: number, draw: () => void): void {
    const { context } = this;
    const outside = this.regions.length;

    context.save();
    context.beginPath();
    context.rect(box.x, box.y, box.width, box.height);
    context.clip();
    context.translate(0, -scroll);
    this._offset = scroll;
    draw();
    this._offset = 0;
    context.restore();
    this._clipRegions(outside, box);
  }

  /** Writes one line, `y` at its middle. */
  text(value: string, x: number, y: number, options: TextOptions = {}): void {
    const { context } = this;

    this._style(options);
    context.fillText(value, x, y);
  }

  /** Writes a paragraph. Returns where the next thing goes, below it. */
  paragraph(
    value: string,
    box: Omit<Box, "height">,
    options: TextOptions = {},
  ): number {
    const lineHeight = (options.size ?? 18) * 1.6;
    let line = "";
    let y = box.y + lineHeight / 2;

    this._style(options);

    for (const word of value.split(" ")) {
      const longer = line === "" ? word : `${line} ${word}`;

      if (line !== "" && this.context.measureText(longer).width > box.width) {
        this.context.fillText(line, box.x, y);
        line = word;
        y += lineHeight;
      } else {
        line = longer;
      }
    }

    this.context.fillText(line, box.x, y);

    return y + lineHeight / 2;
  }

  /** Writes one line, cut at a word with an ellipsis when it is too long. */
  shortText(
    value: string,
    box: Omit<Box, "height">,
    options: TextOptions = {},
  ): void {
    const words = value.split(" ");
    let line = value;

    while (words.length > 1 && this.measure(line, options) > box.width) {
      words.pop();
      line = `${words.join(" ").replace(/[,.;:]$/, "")}…`;
    }

    this.text(line, box.x, box.y, options);
  }

  /** How wide a line would be. */
  measure(value: string, options: TextOptions = {}): number {
    this._style(options);

    return this.context.measureText(value).width;
  }

  fillBox(box: Box, shade: Shade): void {
    this.context.fillStyle = shades[shade];
    this.context.fillRect(box.x, box.y, box.width, box.height);
  }

  /** Draws a box's edges. */
  outline({ x, y, width, height }: Box, shade: Shade): void {
    this.context.strokeStyle = shades[shade];
    this.context.lineWidth = 1;
    this.context.strokeRect(x, y, width, height);
  }

  /** Draws lines through points, each `x, y` after the other. */
  stroke(points: readonly number[], shade: Shade, thickness = 1): void {
    const { context } = this;

    context.strokeStyle = shades[shade];
    context.lineWidth = thickness;
    context.beginPath();
    context.moveTo(points[0]!, points[1]!);

    for (let i = 2; i < points.length; i += 2) {
      context.lineTo(points[i]!, points[i + 1]!);
    }

    context.stroke();
  }

  /** Fills a five-pointed star, `y` at its middle. */
  star({ x, y }: { x: number; y: number }, radius: number, shade: Shade): void {
    const { context } = this;

    context.fillStyle = shades[shade];
    context.beginPath();

    for (let i = 0; i < 10; i += 1) {
      const angle = (i * Math.PI) / 5 - Math.PI / 2;
      const reach = i % 2 === 0 ? radius : radius * 0.42;

      context.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    }

    context.closePath();
    context.fill();
  }

  /** Draws a circle. */
  ring({ x, y }: { x: number; y: number }, radius: number, shade: Shade): void {
    const { context } = this;

    context.strokeStyle = shades[shade];
    context.lineWidth = 1;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.stroke();
  }

  /** Makes a place that can be pressed, or that slides under a drag. */
  press(
    id: string,
    box: Box,
    activate: Region["activate"],
    slide?: Slide,
  ): void {
    const y = box.y - this._offset;

    this.regions.push({
      id,
      ...box,
      y,
      shownFrom: y,
      shownTo: y + box.height,
      activate,
      slide,
    });
  }

  /** Has a drag move what is in the place made last. */
  pan(moveBy: NonNullable<Region["pan"]>): void {
    const region = this.regions.at(-1);

    if (region) region.pan = moveBy;
  }

  isActive(id: string): boolean {
    return this.view.activeId === id;
  }

  protected _style({
    size = 18,
    shade = "body",
    tracking = 0,
    align = "left",
    isMono = false,
  }: TextOptions): void {
    const { context } = this;

    context.font = `${size}px ${isMono ? "'B612 Mono'" : "B612"}, sans-serif`;
    context.fillStyle = shades[shade];
    context.letterSpacing = `${tracking}px`;
    context.textAlign = align;
    context.textBaseline = "middle";
  }

  /** What is scrolled out of its box cannot be pressed, nor the part that is. */
  protected _clipRegions(from: number, box: Box): void {
    for (let i = this.regions.length - 1; i >= from; i -= 1) {
      const region = this.regions[i]!;

      region.shownFrom = Math.max(region.shownFrom, box.y);
      region.shownTo = Math.min(region.shownTo, box.y + box.height);

      if (region.shownFrom >= region.shownTo) this.regions.splice(i, 1);
    }
  }
}
