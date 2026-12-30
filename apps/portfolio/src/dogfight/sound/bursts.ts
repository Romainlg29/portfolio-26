import type { SoundName } from "./heardOf";

/** Noise that dies away, duller as it goes. */
export type Burst = Readonly<{
  hertz: number;
  seconds: number;
  level: number;
  /** How long after the others it begins */
  afterSeconds?: number;
}>;

/** What a sound is made of. */
export type Strike = Readonly<{
  bursts: readonly Burst[];
  /** The airframe's own ring, as metal has it: tones that fit no chord */
  ring?: Readonly<{
    hertz: readonly number[];
    seconds: number;
    level: number;
  }>;
}>;

export const STRIKES: Readonly<Record<SoundName, Strike>> = {
  launch: { bursts: [{ hertz: 900, seconds: 1.5, level: 0.7 }] },
  farLaunch: { bursts: [{ hertz: 900, seconds: 1.5, level: 0.7 }] },
  flare: { bursts: [{ hertz: 380, seconds: 0.16, level: 0.6 }] },
  /** A cannon round into the visitor's own jet: a crack, and a knock */
  round: {
    bursts: [
      { hertz: 2200, seconds: 0.05, level: 0.6 },
      { hertz: 190, seconds: 0.25, level: 0.9 },
    ],
    ring: { hertz: [430, 1130, 1870], seconds: 0.18, level: 0.05 },
  },
  /** A missile that bursts beside it: splinters, and a blow that stays */
  missile: {
    bursts: [
      { hertz: 1500, seconds: 0.25, level: 0.8 },
      { hertz: 110, seconds: 1.5, level: 1.5 },
    ],
    ring: { hertz: [170, 390, 910], seconds: 0.7, level: 0.09 },
  },
  /** Far off, and dull */
  boom: { bursts: [{ hertz: 100, seconds: 1.8, level: 0.9 }] },
  /** The shock of a jet's nose, and that of its tail: two claps, with a push behind */
  sonicBoom: {
    bursts: [
      { hertz: 1100, seconds: 0.07, level: 0.9 },
      { hertz: 80, seconds: 0.5, level: 1.6 },
      { hertz: 1100, seconds: 0.09, level: 0.8, afterSeconds: 0.11 },
      { hertz: 65, seconds: 1.1, level: 1.5, afterSeconds: 0.11 },
    ],
  },
  /** Wheels that come down: the legs' thud, and the tyres that spin up */
  touchdown: {
    bursts: [
      { hertz: 75, seconds: 0.45, level: 1.5 },
      { hertz: 1300, seconds: 0.22, level: 0.4, afterSeconds: 0.02 },
    ],
  },
  /** The jet's own skin on the runway */
  scrape: {
    bursts: [
      { hertz: 95, seconds: 0.7, level: 1.5 },
      { hertz: 1900, seconds: 0.5, level: 0.7 },
    ],
    ring: { hertz: [310, 730, 1370], seconds: 0.4, level: 0.06 },
  },
  tyreBurst: {
    bursts: [
      { hertz: 1700, seconds: 0.08, level: 1.2 },
      { hertz: 140, seconds: 0.5, level: 1.4 },
    ],
  },
  /** Steel that gives way, and what falls on the runway after it */
  legBreaks: {
    bursts: [
      { hertz: 900, seconds: 0.18, level: 1.1 },
      { hertz: 90, seconds: 0.9, level: 1.6 },
      { hertz: 1500, seconds: 0.3, level: 0.6, afterSeconds: 0.16 },
    ],
    ring: { hertz: [210, 540, 1190], seconds: 0.6, level: 0.09 },
  },
  /** A crack, where it is near enough, and what rolls after it */
  thunder: {
    bursts: [
      { hertz: 420, seconds: 0.5, level: 0.5 },
      { hertz: 85, seconds: 3.6, level: 1.3 },
    ],
  },
};
