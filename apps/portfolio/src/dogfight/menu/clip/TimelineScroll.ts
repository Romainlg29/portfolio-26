import type { ClipPreview } from "../../clips/ClipPreview";
import type { Overlay } from "../../replay/FlightReplay";
import { pause } from "./editing";
import { useEditor, zoomTimeline } from "./useEditor";

/** So long after the last of a scroll that a finger set going, it is over. */
const RESTS_MILLISECONDS = 160;
const HOLDS_PIXELS = 4;
const ZOOM_A_PIXEL = 0.01;
const PULLED = ".line-end, .line-text";
const SLIDES = "translate 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * Keeps what is under the playhead and what is in the picture the same: the clip that
 * plays moves the timeline, and a hand that moves the timeline goes through the clip.
 */
export class TimelineScroll implements Overlay {
  protected readonly _preview: ClipPreview;
  protected readonly _box: HTMLElement;
  /** What is scrolled in it */
  protected readonly _line: HTMLElement;
  /** Where it was put, to know a scroll of the visitor's own from that */
  protected _put = 0;
  protected _restsAt = 0;
  protected _shift = 0;

  constructor(preview: ClipPreview, box: HTMLElement, line: HTMLElement) {
    this._preview = preview;
    this._box = box;
    this._line = line;
  }

  connect(): () => void {
    const { _box: box } = this;
    const listening = new AbortController();
    const { signal } = listening;

    box.addEventListener("scroll", () => this._follow(), { signal });
    box.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        if (event.ctrlKey) zoomTimeline(Math.exp(-event.deltaY * ZOOM_A_PIXEL));
        else box.scrollLeft += event.deltaX + event.deltaY;
      },
      { signal, passive: false },
    );
    this._dragByMouse(signal);
    this._pinch(signal);

    return () => listening.abort();
  }

  /** @hot */
  show(): void {
    if (useEditor.getState().isHeld) return;
    if (performance.now() < this._restsAt) return;
    if (this._shift !== 0) this._slideBack();

    const wanted = this._preview.elapsed * useEditor.getState().pixels;

    if (Math.abs(this._box.scrollLeft - wanted) >= 0.5) this._scroll(wanted);
  }

  /** Has all be further to the right, while the start of a part is pulled. */
  shift(pixels: number): void {
    this._shift = pixels;
    this._line.style.transition = "none";
    this._line.style.translate = `${pixels}px`;
  }

  /** What was pulled comes under the playhead by a slide, and not by a jump. */
  protected _slideBack(): void {
    const { _line: line, _box: box } = this;
    const before = box.scrollLeft;

    this._scroll(this._preview.elapsed * useEditor.getState().pixels);
    line.style.translate = `${this._shift + box.scrollLeft - before}px`;
    // Has the browser take that in before it is to slide
    line.getBoundingClientRect();
    line.style.transition = SLIDES;
    line.style.translate = "0px";
    this._shift = 0;
  }

  protected _scroll(pixels: number): void {
    this._box.scrollLeft = pixels;
    // It is whole pixels in some browsers
    this._put = this._box.scrollLeft;
  }

  protected _follow(): void {
    const { scrollLeft } = this._box;

    if (useEditor.getState().isHeld) return;
    if (Math.abs(scrollLeft - this._put) < 1) return;

    this._put = scrollLeft;
    this._restsAt = performance.now() + RESTS_MILLISECONDS;
    pause();
    this._preview.goTo(scrollLeft / useEditor.getState().pixels);
  }

  /** A finger scrolls by itself, and a mouse only by its wheel. */
  protected _dragByMouse(signal: AbortSignal): void {
    const { _box: box } = this;
    let from: { x: number; left: number } | null = null;
    let hasMoved = false;

    box.addEventListener(
      "pointerdown",
      (event) => {
        hasMoved = false;
        if (event.pointerType === "touch" || event.button !== 0) return;
        // These are pulled themselves
        if (event.target instanceof Element && event.target.closest(PULLED)) {
          return;
        }

        from = { x: event.clientX, left: box.scrollLeft };
      },
      { signal },
    );
    addEventListener(
      "pointermove",
      (event) => {
        if (!from) return;

        const pixels = event.clientX - from.x;

        hasMoved ||= Math.abs(pixels) > HOLDS_PIXELS;
        if (hasMoved) box.scrollLeft = from.left - pixels;
      },
      { signal },
    );
    addEventListener(
      "pointerup",
      () => {
        from = null;
      },
      { signal },
    );
    // What was dragged was not pressed
    box.addEventListener(
      "click",
      (event) => {
        if (hasMoved) event.stopPropagation();
      },
      { signal, capture: true },
    );
  }

  protected _pinch(signal: AbortSignal): void {
    let apart = 0;
    const spread = ({ touches }: TouchEvent): number => {
      const [one, two] = touches;

      return one && two ? Math.abs(one.clientX - two.clientX) : 0;
    };

    this._box.addEventListener(
      "touchstart",
      (event) => {
        apart = spread(event);
      },
      { signal, passive: true },
    );
    this._box.addEventListener(
      "touchmove",
      (event) => {
        const now = spread(event);

        if (now === 0) return;

        event.preventDefault();
        if (apart > 0) zoomTimeline(now / apart);
        apart = now;
      },
      { signal, passive: false },
    );
  }
}
