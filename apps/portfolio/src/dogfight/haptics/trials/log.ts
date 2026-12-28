import { create } from "zustand";
import { TickRun } from "../TickRun";

/** What the browser told a trial, and which ticks were asked of the phone. */
export type Count = Readonly<{ events: string; hold: number; tap: number }>;

const NONE: Count = { events: "", hold: 0, tap: 0 };
/** As many of the last events as there is room for. */
const SHOWN_EVENTS = 6;

export const useCounts = create<Readonly<Record<number, Count>>>(() => ({}));

export const readCount = (trial: number): Count =>
  useCounts.getState()[trial] ?? NONE;

const write = (trial: number, change: Partial<Count>): void =>
  useCounts.setState({ [trial]: { ...readCount(trial), ...change } });

/** Says an event once, however often it comes in a row. */
export const tell = (trial: number, name: string): void => {
  const events = readCount(trial).events.split(" ").filter(Boolean);

  if (events.at(-1) === name) return;

  write(trial, { events: [...events, name].slice(-SHOWN_EVENTS).join(" ") });
};

/** A trial's own ticks, which it counts by the way they were made. */
export class Trial {
  readonly number: number;
  protected readonly _run = new TickRun();

  constructor(number: number) {
    this.number = number;
  }

  readonly play = (pattern: readonly number[]): void =>
    this._run.play(pattern, performance.now());

  readonly takeHold = (milliseconds: number): boolean =>
    this._count("hold", this._run.take(milliseconds));

  readonly takeTap = (milliseconds: number): boolean =>
    this._count("tap", this._run.take(milliseconds));

  protected _count(way: "hold" | "tap", isDue: boolean): boolean {
    if (isDue) {
      write(this.number, { [way]: readCount(this.number)[way] + 1 });
    }

    return isDue;
  }
}
