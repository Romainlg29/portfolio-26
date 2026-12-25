import type { Scope } from "./Scope";

/** What a trained pilot in a suit takes for good, in g. */
const BEARABLE_LOAD = 6.8;
const BEARABLE_PUSH = -1.6;
/** For one g too many, how much of the sight goes in a second. */
const LOSS_RATE = 0.16;
const RECOVERY_RATE = 0.55;
/** The middle of the sight goes last, and never quite: it is a game. */
const MOST_LOSS = 0.92;

/** What the blood does under load: the sight goes from its edges. */
export class Strain {
  /** Below zero the blood is in the head, and the sight goes red */
  protected _loss = 0;

  /** From -1, all red, to 1, all dark */
  get loss(): number {
    return this._loss;
  }

  reset(): void {
    this._loss = 0;
  }

  advance(loadFactor: number, seconds: number): void {
    if (loadFactor > BEARABLE_LOAD) {
      this._loss += (loadFactor - BEARABLE_LOAD) * LOSS_RATE * seconds;
    } else if (loadFactor < BEARABLE_PUSH) {
      this._loss += (loadFactor - BEARABLE_PUSH) * LOSS_RATE * 2 * seconds;
    } else {
      const back = RECOVERY_RATE * seconds;

      this._loss -=
        Math.sign(this._loss) * Math.min(Math.abs(this._loss), back);
    }

    this._loss = Math.min(Math.max(this._loss, -MOST_LOSS), MOST_LOSS);
  }

  paint({ context, width, height, middleX, middleY }: Scope): void {
    const loss = Math.abs(this._loss);

    if (loss < 0.02) return;

    const edge = Math.hypot(width, height) / 2;
    const color = this._loss < 0 ? "90, 8, 4" : "4, 5, 7";
    const shade = context.createRadialGradient(
      middleX,
      middleY,
      edge * (1 - loss) * 0.7,
      middleX,
      middleY,
      edge * (1.25 - loss * 0.7),
    );

    shade.addColorStop(0, `rgba(${color}, ${loss * 0.45})`);
    shade.addColorStop(1, `rgba(${color}, ${Math.min(loss * 1.6, 1)})`);
    context.fillStyle = shade;
    context.fillRect(0, 0, width, height);
  }
}
