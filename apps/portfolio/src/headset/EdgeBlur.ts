import type { WebGPURenderer } from "three/webgpu";

/** What the picture's edges are drawn with: from sharp to a headset's most. */
const STEPS = [0.33, 0.67, 1] as const;
/** What a headset is asked for, and has if it does not say. */
const FRAMES_A_SECOND = 72;
/** How many frames are judged together. */
const JUDGED_FRAMES = 144;
/** A frame is late from this many times its due on. */
const LATE = 1.4;
/** Of the judged, late now and then is a hitch, and more is too much to draw. */
const MOST_LATE = 20;

/**
 * Has a headset draw the picture's edges coarser, but only once its frames come
 * late: that blurs what is read there. It does not go back, or it would be seen
 * to come and go.
 */
export class EdgeBlur {
  protected readonly _renderer: WebGPURenderer;
  protected readonly _session: XRSession;
  protected _step = 0;
  protected _last = 0;
  protected _frames = 0;
  protected _late = 0;

  constructor(renderer: WebGPURenderer, session: XRSession) {
    this._renderer = renderer;
    this._session = session;
    renderer.xr.setFoveation(STEPS[0]);
  }

  /**
   * Takes in a frame.
   * @hot
   */
  track(milliseconds: number): void {
    const due = 1000 / (this._session.frameRate ?? FRAMES_A_SECOND);

    if (this._last > 0 && milliseconds - this._last > due * LATE) {
      this._late += 1;
    }
    this._last = milliseconds;
    this._frames += 1;
    if (this._frames < JUDGED_FRAMES) return;

    if (this._late > MOST_LATE && this._step < STEPS.length - 1) {
      this._step += 1;
      this._renderer.xr.setFoveation(STEPS[this._step]!);
    }
    this._frames = 0;
    this._late = 0;
  }
}
