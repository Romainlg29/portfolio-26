import { CanvasTexture, SRGBColorSpace, type Vector4 } from "three";
import type { ScreenBox } from "@/desk";
import { type Box, type ConsoleView, Painter } from "./Painter";
import { CONSOLE_WIDTH, nextRegion, type Region, regionAt } from "./regions";
import { caretPosition } from "./screens/caret";
import { layout } from "./theme";

/** Draws a page, and returns how tall its body is, for it to scroll. */
export type Paint = (painter: Painter, scroll: number) => number;

/** About a row: how far the arrow keys scroll to find another. */
const STEP_UNITS = 60;

const drawNothing: Paint = () => 0;

/**
 * One screen: a canvas drawn again only when what it shows has changed, the
 * texture it fills, and what a pointer or the keys do to it.
 */
export class Console {
  readonly texture: CanvasTexture;
  /** Called when it should be drawn again */
  onChange: (() => void) | null = null;
  /** Called when what is under the pointer changes, by a move or a scroll */
  onHover: ((region: Region | null) => void) | null = null;
  /** How many times it has been drawn */
  drawCount = 0;

  protected readonly _painter: Painter;
  protected readonly _height: number;
  protected _paint: Paint = drawNothing;
  protected _hoveredId: string | null = null;
  /** The pointer's place on the mesh, null while it is elsewhere */
  protected _pointer: { across: number; down: number } | null = null;
  protected _focusedId: string | null = null;
  protected _query = "";
  protected _scroll = 0;
  protected _bodyHeight = 0;
  protected _isStale = true;
  /** What of it is stale, null for all */
  protected _stalePart: Box | null = null;

  /**
   * @param widthPixels The canvas's width
   * @param aspect The screen's width over its height
   */
  constructor(widthPixels: number, aspect: number) {
    const canvas = document.createElement("canvas");

    canvas.width = widthPixels;
    canvas.height = Math.round(widthPixels / aspect);
    this._height = CONSOLE_WIDTH / aspect;
    this._painter = new Painter(canvas.getContext("2d", { alpha: false })!);
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    // The screens' coordinates run down, as glTF's do
    this.texture.flipY = false;
  }

  get query(): string {
    return this._query;
  }

  get height(): number {
    return this._height;
  }

  get aspect(): number {
    return CONSOLE_WIDTH / this._height;
  }

  /** Whether something on it moved by itself when it was last drawn. */
  get isMoving(): boolean {
    return this._painter.isMoving;
  }

  /** The region at a point of the mesh. */
  regionAt(across: number, down: number): Region | null {
    return regionAt(this._painter.regions, across, down, this._height);
  }

  /** Writes the prompt's caret, its centre and half its size. */
  placeCaret(caret: Vector4): void {
    const { x, y, width, height } = caretPosition(this._painter);

    caret.set(
      (x + width / 2) / CONSOLE_WIDTH,
      y / this._height,
      width / 2 / CONSOLE_WIDTH,
      height / 2 / this._height,
    );
  }

  /** Shows a page from its top. */
  show(paint: Paint): void {
    this._paint = paint;
    this._scroll = 0;
    this._focusedId = null;
    this._query = "";
    this.refresh();
  }

  /**
   * Draws the page again before the next frame.
   * @param part What alone has changed, which costs less than all of it
   */
  refresh(part: Box | null = null): void {
    // Two parts at once are rare, and all of it is then as good
    this._stalePart = this._isStale && this._stalePart !== part ? null : part;
    this._isStale = true;
    this.onChange?.();
  }

  /** Draws the page if it has changed. Returns whether it did. */
  flush(): boolean {
    if (!this._isStale) return false;

    this._draw();
    // The page may have scrolled, or changed, under a pointer that is still
    if (this._findHovered()) this._draw();
    this.texture.needsUpdate = true;
    this.drawCount += 1;

    return true;
  }

  protected _draw(): void {
    const view: ConsoleView = {
      activeId: this._hoveredId ?? this._focusedId,
      query: this._query,
    };

    this._painter.begin(this._height, view, this._stalePart);
    this._isStale = false;
    this._stalePart = null;
    this._bodyHeight = this._paint(this._painter, this._scroll);
    this._painter.end();
  }

  /** Reads what is under the pointer again. Returns whether it changed. */
  protected _findHovered(): boolean {
    const region =
      this._pointer === null
        ? null
        : this.regionAt(this._pointer.across, this._pointer.down);
    const id = region?.id ?? null;

    if (id === this._hoveredId) return false;

    this._hoveredId = id;
    this.onHover?.(region);

    return true;
  }

  /** Moves the pointer to a point of the mesh; null when it leaves. */
  hover(across: number | null, down = 0): Region | null {
    this._pointer = across === null ? null : { across, down };
    if (this._findHovered()) this.refresh();

    return across === null ? null : this.regionAt(across, down);
  }

  /**
   * Moves the arrow keys' place by one, and the page with it: from none it
   * starts under the tabs, and past the last in sight it brings in the next.
   */
  focusNext(step: 1 | -1): void {
    const { regions } = this._painter;
    const body = regions.filter(({ y, height }) => y + height > layout.bodyY);
    const edge = step === 1 ? body.at(-1) : body[0];

    if (edge !== undefined && edge.id === this._focusedId) {
      this.scrollBy(step * STEP_UNITS);
      this.flush();
    }

    const region =
      this._focusedId === null && step === 1
        ? (body[0] ?? regions[0])
        : nextRegion(regions, this._focusedId, step);

    // The arrows have it now, until the pointer moves again
    this.hover(null);
    this._focusedId = region?.id ?? null;
    if (region) this._bringIn(region);
    this.refresh();
  }

  /** Puts the keyboard's place on a region, or on none. */
  focus(id: string | null): void {
    if (id === this._focusedId) return;

    this._focusedId = id;
    this.refresh();
  }

  /** The region Enter presses. */
  get focused(): Region | null {
    const { regions } = this._painter;

    return regions.find((region) => region.id === this._focusedId) ?? null;
  }

  /** Where a region is, as shares of the screen, or null for one not drawn. */
  boxOf(id: string): ScreenBox | null {
    const region = this._painter.regions.find((found) => found.id === id);

    return region
      ? {
          left: region.x / CONSOLE_WIDTH,
          right: (region.x + region.width) / CONSOLE_WIDTH,
          top: region.y / this._height,
          bottom: (region.y + region.height) / this._height,
        }
      : null;
  }

  /**
   * Moves the slider the arrow keys are on by a step.
   * @returns Whether they are on one
   */
  stepFocused(direction: 1 | -1): boolean {
    const slide = this.focused?.slide;

    slide?.step(direction);

    return slide !== undefined;
  }

  type(query: string): void {
    if (query === this._query) return;

    this._query = query;
    this.refresh();
  }

  /** Moves the page by some units, within its length. */
  scrollBy(units: number): void {
    const visible = this._height - layout.bodyY - layout.footer;
    const longest = Math.max(0, this._bodyHeight - visible);
    const scroll = Math.min(longest, Math.max(0, this._scroll + units));

    if (scroll === this._scroll) return;

    this._scroll = scroll;
    this.refresh();
  }

  /** Scrolls a row cut by the page's edge into sight. */
  protected _bringIn({ y, height }: Region): void {
    const bottom = this._height - layout.footer;

    if (y < layout.bodyY && y + height > layout.bodyY) {
      this.scrollBy(y - layout.bodyY);
    } else if (y < bottom && y + height > bottom) {
      this.scrollBy(y + height - bottom);
    }
  }

  dispose(): void {
    this.texture.dispose();
  }
}
