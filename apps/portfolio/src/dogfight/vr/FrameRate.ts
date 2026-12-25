const JUDGED_MILLISECONDS = 1000;

/** How many frames a headset is given a second, counted for a second each. */
export class FrameRate {
  perSecond = 0;

  protected _frames = 0;
  protected _since = 0;

  /**
   * @param time When this frame is drawn, milliseconds
   * @hot
   */
  add(time: number): void {
    const passed = time - this._since;

    this._frames += 1;
    if (passed < JUDGED_MILLISECONDS) return;

    this.perSecond = Math.round((this._frames * 1000) / passed);
    this._frames = 0;
    this._since = time;
  }
}
