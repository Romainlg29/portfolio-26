import { useCockpit } from "@/jet/cockpit/useCockpit";
import type { Chime } from "../school/School";
import type { Alert } from "./Annunciator";

/** Tones of the caution panel: hertz of each, one after the other. */
export const ALERTS: Readonly<
  Record<Alert, Readonly<{ hertz: readonly number[]; seconds: number }>>
> = {
  caution: { hertz: [660, 520], seconds: 0.16 },
  warning: { hertz: [780, 980, 780, 980], seconds: 0.11 },
};
export const ALERT_LEVEL = 0.09;

/** What an instructor is pleased with: tones of one chord, upwards. */
export const CHIMES: Readonly<
  Record<Chime, Readonly<{ hertz: readonly number[]; seconds: number }>>
> = {
  move: { hertz: [880], seconds: 0.09 },
  goal: { hertz: [659, 880], seconds: 0.12 },
  perfect: { hertz: [659, 880, 1109, 1319], seconds: 0.1 },
  pass: { hertz: [440, 554, 659, 880, 1109, 1319], seconds: 0.16 },
};
export const CHIME_LEVEL = 0.2;

/** What the knobs of a cockpit leave of a tone: 1 where they are left. */
export const volumeOf = (knob: "first-volume" | "second-volume"): number => {
  const { knobs } = useCockpit.getState();

  return 4 * (knobs[knob] ?? 0.5) * (knobs["panel-volume"] ?? 0.5);
};

/** One part of the helmet has passed its test. */
export const PASSED = { hertz: 1560, seconds: 0.05, level: 0.16 } as const;

const VOLUME = 0.5;
/** What is left of it while somebody speaks. */
const UNDER_WORDS = 0.55;
/** What is heard of it behind a dark visor. */
const QUIET = 0.3;

/**
 * How loud the seat is.
 * @param light How much the visor lets through
 */
export const loudnessOf = (light: number, isTalkedOver: boolean): number =>
  VOLUME * (isTalkedOver ? UNDER_WORDS : 1) * (QUIET + (1 - QUIET) * light);
