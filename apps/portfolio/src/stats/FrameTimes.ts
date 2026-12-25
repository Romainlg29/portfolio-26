/** Past it, a frame is only "long": the last place counts them all. */
const LONGEST_MILLISECONDS = 500;
/** Fewer say nothing of how fast it is. */
const FEWEST_FRAMES = 60;

export type FrameSummary = {
  frames: number;
  seconds: number;
  /** Frames a second, while anything moved */
  fps: number;
  /** The same for the slowest frame in a hundred */
  fpsLow: number;
  worstMilliseconds: number;
  /** Frames that took longer than two of a 60 Hz screen, in a hundred */
  longPercent: number;
};

const LONG_MILLISECONDS = 34;

/** How long frames took, by the millisecond: the same few bytes for any visit. */
export class FrameTimes {
  protected readonly _counts = new Uint32Array(LONGEST_MILLISECONDS + 1);
  protected _frames = 0;
  protected _milliseconds = 0;
  protected _worst = 0;

  /** @hot */
  add(milliseconds: number): void {
    const place = Math.min(Math.round(milliseconds), LONGEST_MILLISECONDS);

    this._counts[place]! += 1;
    this._frames += 1;
    this._milliseconds += milliseconds;
    this._worst = Math.max(this._worst, milliseconds);
  }

  /** What they come to, or null when there are too few to say. */
  read(): FrameSummary | null {
    if (this._frames < FEWEST_FRAMES) return null;

    let long = 0;

    for (let i = LONG_MILLISECONDS; i <= LONGEST_MILLISECONDS; i += 1) {
      long += this._counts[i]!;
    }

    return {
      frames: this._frames,
      seconds: Math.round(this._milliseconds / 100) / 10,
      fps: Math.round((this._frames * 1000) / this._milliseconds),
      fpsLow: Math.round(1000 / this._slowest(0.01)),
      worstMilliseconds: Math.round(this._worst),
      longPercent: Math.round((long * 1000) / this._frames) / 10,
    };
  }

  clear(): void {
    this._counts.fill(0);
    this._frames = 0;
    this._milliseconds = 0;
    this._worst = 0;
  }

  /** The time that only a share of the frames reach. */
  protected _slowest(share: number): number {
    let left = Math.ceil(this._frames * share);
    let place = LONGEST_MILLISECONDS;

    while (place > 1) {
      left -= this._counts[place]!;
      if (left <= 0) break;
      place -= 1;
    }

    return place;
  }
}
