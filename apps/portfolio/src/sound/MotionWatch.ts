import type { MovingPart } from "./movingParts";

/** Slower than this, of its travel a second, a part makes no sound. */
const LEAST_SPEED = 0.004;
/** More of its travel than this in one frame is a jump, and not a move. */
const JUMP = 0.25;
/** As near as this to a stop, a part is there. */
const AT_END = 0.0005;

type Tell = (part: MovingPart, speedShare: number, isAtEnd: boolean) => void;

const ENDS = [0, 1] as const;

const isAt = (share: number, stop: number): boolean =>
  Math.abs(share - stop) <= AT_END;

/** Whether a part has just come to one of its stops. @hot */
const isStopping = (
  { stopsAt = ENDS }: MovingPart,
  before: number,
  share: number,
): boolean => {
  for (let i = 0; i < stopsAt.length; i += 1) {
    if (isAt(share, stopsAt[i]!) && !isAt(before, stopsAt[i]!)) return true;
  }

  return false;
};

/** Finds out which parts move, and how fast, from where they are. */
export class MotionWatch {
  protected readonly _parts: readonly MovingPart[];
  /** Of each part, where every node or clip of it was, 0 to 1 */
  protected readonly _shares: readonly Float64Array[];
  protected readonly _read: (part: MovingPart, index: number) => number;

  /** @param read Where one of a part's nodes is now, 0 to 1 of its travel */
  constructor(
    parts: readonly MovingPart[],
    read: (part: MovingPart, index: number) => number,
  ) {
    this._parts = parts;
    this._read = read;
    this._shares = parts.map((part) =>
      Float64Array.from({ length: part.nodes?.length ?? 1 }, (_value, index) =>
        read(part, index),
      ),
    );
  }

  /**
   * Looks again after some time, and tells of each part that has moved.
   * @hot
   */
  step(deltaSeconds: number, tell: Tell): void {
    for (let i = 0; i < this._parts.length; i += 1) {
      const part = this._parts[i]!;
      const shares = this._shares[i]!;
      let fastest = 0;
      let isAtEnd = false;

      for (let j = 0; j < shares.length; j += 1) {
        const share = this._read(part, j);
        const before = shares[j]!;
        const change = Math.abs(share - before);

        shares[j] = share;
        if (change > JUMP || !(change > 0)) continue;

        fastest = Math.max(fastest, change / deltaSeconds);
        isAtEnd ||= isStopping(part, before, share);
      }

      if (fastest < LEAST_SPEED) continue;

      tell(part, Math.min(1, fastest / part.fullSpeed), isAtEnd);
    }
  }
}
