import { MathUtils } from "three";

/** With more than this left of the pilot, nobody hears them breathe. */
const CALM_STAMINA = 0.85;
/** Of one breath, from fairly fresh to spent. */
const EASY_SECONDS = 2.6;
const SPENT_SECONDS = 1;
const LOUDEST = 0.75;
/** Of a breath, how much of it goes in, and then how much goes out. */
const IN_SHARE = 0.4;
const OUT_SHARE = 0.45;
const IN_HERTZ = 1500;
const OUT_HERTZ = 750;
/** In is the fainter of the two. */
const IN_LEVEL = 0.6;

export type Breath = Readonly<{ level: number; hertz: number }>;

const swell = (share: number): number => Math.sin(Math.PI * share);

/** How a pilot breathes: the more they are spent, the faster and the louder. */
export class Breathing {
  /** Of the breath that is under way */
  protected _share = 0;

  /** @param stamina Below zero they have fainted, and nothing is heard */
  advance({ stamina }: { stamina: number }, seconds: number): Breath {
    const effort = MathUtils.clamp(1 - stamina / CALM_STAMINA, 0, 1);
    const isOut = stamina < 0;

    if (isOut || effort === 0) {
      this._share = 0;

      return { level: 0, hertz: IN_HERTZ };
    }

    const lasts = MathUtils.lerp(EASY_SECONDS, SPENT_SECONDS, effort);
    const share = (this._share + seconds / lasts) % 1;
    const loud = LOUDEST * Math.sqrt(effort);

    this._share = share;
    if (share < IN_SHARE) {
      return {
        level: IN_LEVEL * loud * swell(share / IN_SHARE),
        hertz: IN_HERTZ,
      };
    }

    const out = Math.min((share - IN_SHARE) / OUT_SHARE, 1);

    return { level: loud * swell(out), hertz: OUT_HERTZ };
  }
}
