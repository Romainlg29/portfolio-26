import type { Line } from "./lines";

/** So many at a time: the picture's own files are on their way too. */
const AT_ONCE = 4;

/**
 * The recordings of one voice, each fetched once and kept as sound. They
 * are Opus in WebM, which Safari's Web Audio has read for longer than Opus in Ogg.
 */
export class Clips {
  protected readonly _context: BaseAudioContext;
  protected readonly _folder: string;
  protected readonly _clips = new Map<Line, AudioBuffer | null>();
  protected readonly _asked = new Set<Line>();

  constructor(context: BaseAudioContext, voice: string) {
    this._context = context;
    this._folder = `/voices/${voice}`;
  }

  /** The recording of a line, which is asked for if it is not there. */
  find(line: Line): AudioBuffer | null | undefined {
    if (!this._asked.has(line)) void this._fetch(line);

    return this._clips.get(line);
  }

  /** Has them at hand before their turn comes. */
  async preload(lines: Iterable<Line>): Promise<void> {
    const left = [...new Set(lines)].filter((line) => !this._asked.has(line));
    const fetchNext = async (): Promise<void> => {
      while (left.length > 0) {
        const line = left.shift()!;

        // One after the other is the point of it
        if (!this._asked.has(line)) await this._fetch(line);
      }
    };

    await Promise.all(Array.from({ length: AT_ONCE }, fetchNext));
  }

  /** What cannot be had is left unsaid: all of it is written as well. */
  protected async _fetch(line: Line): Promise<void> {
    this._asked.add(line);
    try {
      const response = await fetch(`${this._folder}/${line}.webm`);

      if (!response.ok) throw new Error(`${response.status}`);

      const bytes = await response.arrayBuffer();

      this._clips.set(line, await this._context.decodeAudioData(bytes));
    } catch {
      this._clips.set(line, null);
    }
  }
}
