/**
 * How long frames take where one is drawn only when something changed. What passed
 * since the last one is no frame if the screen had one in between that nobody asked
 * for: then nothing moved, and nothing was late.
 */
export class FrameRun {
  protected _last = 0;
  /** When the screen had its next frame after the last one drawn */
  protected _following: number | null = null;

  /**
   * To be called in each frame that is drawn.
   * @returns Milliseconds since the one before, or 0 if they do not belong together
   * @hot
   */
  next(): number {
    const now = Number(document.timeline.currentTime ?? performance.now());
    const isInRow = this._following === null || this._following >= now;
    const passed = this._last > 0 && isInRow ? now - this._last : 0;

    this._last = now;
    this._following = null;
    requestAnimationFrame(this._note);

    return passed;
  }

  /** @hot */
  protected readonly _note = (time: number): void => {
    this._following ??= time;
  };
}
