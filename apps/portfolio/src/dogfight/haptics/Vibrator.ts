import { FEELS, type FeelName, lengthOf, strengthOf } from "./feels";

/** The browser's own, or a test's. */
type Vibrate = (pattern: number | number[]) => unknown;

/**
 * Has the phone vibrate, one thing at a time: a motor has only one, and what
 * is asked for meanwhile would pile up behind it.
 */
export class Vibrator {
  protected readonly _vibrate: Vibrate;
  protected _felt: FeelName | null = null;
  protected _endsAt = -Infinity;
  protected readonly _beganAt = new Map<FeelName, number>();

  constructor(vibrate: Vibrate) {
    this._vibrate = vibrate;
  }

  /** What is felt at a time, or null. */
  feltAt(milliseconds: number): FeelName | null {
    return milliseconds < this._endsAt ? this._felt : null;
  }

  /** Lets it be felt, unless something as strong still is. */
  feel(name: FeelName, milliseconds: number): void {
    const felt = this.feltAt(milliseconds);
    const beganAt = this._beganAt.get(name) ?? -Infinity;
    const { pattern, restMilliseconds } = FEELS[name];

    if (felt && strengthOf(felt) >= strengthOf(name)) return;
    if (milliseconds - beganAt < restMilliseconds) return;

    this._felt = name;
    this._endsAt = milliseconds + lengthOf(name);
    this._beganAt.set(name, milliseconds);
    this._vibrate([...pattern]);
  }

  /** Ends one at once, as the gun when it is let go of. */
  end(name: FeelName, milliseconds: number): void {
    if (this.feltAt(milliseconds) === name) this.stop();
  }

  /** Ends whatever is felt. */
  stop(): void {
    if (this._felt === null) return;

    this._felt = null;
    this._endsAt = -Infinity;
    this._vibrate(0);
  }
}
