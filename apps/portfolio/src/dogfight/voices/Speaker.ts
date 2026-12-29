import type { Line } from "./lines";

/** A recording: what plays, or null where there is none. Undefined while it is fetched. */
export type FindClip = (line: Line) => AudioBuffer | null | undefined;

/** What makes one recording heard. */
export type Play = (clip: AudioBuffer) => { stop: () => void };

type Waiting = { line: Line; untilSeconds: number };

/** The breath between two lines. */
const GAP_SECONDS = 0.12;

/**
 * One voice, which says one thing at a time. It goes by the clock that it is told, and
 * knows nothing of where a recording comes from or how it is played.
 */
export class Speaker {
  protected readonly _find: FindClip;
  protected readonly _play: Play;
  protected _waiting: Waiting[] = [];
  protected _said: { stop: () => void; endsAt: number } | null = null;
  protected _now = 0;

  constructor(find: FindClip, play: Play) {
    this._find = find;
    this._play = play;
  }

  get isSpeaking(): boolean {
    return this._said !== null;
  }

  /** Whether there is anything to say, or being said. */
  get isBusy(): boolean {
    return this.isSpeaking || this._waiting.length > 0;
  }

  /** Says these now, and forgets all that it was about to say. */
  say(lines: readonly Line[]): void {
    this.hush();
    this.add(lines);
  }

  /**
   * Says these after what it says now.
   * @param mostSeconds For how long they are worth saying
   */
  add(lines: readonly Line[], mostSeconds = Infinity): void {
    const untilSeconds = this._now + mostSeconds;

    // Asked for at once, to be there by its turn
    for (const line of lines) {
      this._find(line);
      this._waiting.push({ line, untilSeconds });
    }
  }

  hush(): void {
    this._waiting = [];
    this._said?.stop();
    this._said = null;
  }

  /**
   * Goes on to the next line, if it is its turn.
   * @param now The clock, in seconds
   * @param mayBegin Whether nobody else speaks
   */
  advance(now: number, mayBegin = true): void {
    this._now = now;
    if (this._said) {
      if (now < this._said.endsAt) return;

      this._said = null;
    }
    if (!mayBegin) return;

    while (this._waiting.length > 0) {
      const { line, untilSeconds } = this._waiting[0]!;
      const clip = now > untilSeconds ? null : this._find(line);

      if (clip === undefined) return;

      this._waiting.shift();
      if (!clip) continue;

      this._said = {
        ...this._play(clip),
        endsAt: now + clip.duration + GAP_SECONDS,
      };

      return;
    }
  }
}
