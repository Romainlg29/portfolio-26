import { MathUtils } from "three";
import type { Scope } from "./Scope";

/** With less than this left of the pilot, the sight starts to go. */
const SEES_WELL_STAMINA = 0.6;
/** It comes back as soon as they ease off: all of it goes from here on, in g. */
const HEAVY_LOAD = 6;
/** And none of it under this. */
const LIGHT_LOAD = 3;
const BEARABLE_PUSH = -1.5;
/** For one g too few, how much of the sight goes red in a second. */
const REDDENS_RATE = 0.32;
/** How soon the blood follows. */
const FOLLOWS_SECONDS = 0.5;
/** The middle of the sight goes last, and never quite: it is a game. */
const MOST_LOSS = 0.85;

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

  advance(
    { loadFactor, stamina }: { loadFactor: number; stamina: number },
    seconds: number,
  ): void {
    if (loadFactor < BEARABLE_PUSH) {
      this._loss += (loadFactor - BEARABLE_PUSH) * REDDENS_RATE * seconds;
    } else {
      const spent = MathUtils.clamp(1 - stamina / SEES_WELL_STAMINA, 0, 1);
      const dark =
        spent * MathUtils.smoothstep(loadFactor, LIGHT_LOAD, HEAVY_LOAD);

      this._loss +=
        (dark - this._loss) * (1 - Math.exp(-seconds / FOLLOWS_SECONDS));
    }

    this._loss = MathUtils.clamp(this._loss, -MOST_LOSS, MOST_LOSS);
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
