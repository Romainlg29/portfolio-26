import { create } from "zustand";

const STEP = "step-";
/** Whom a battle is asked against, as a wish without its battle is written. */
const OPPONENTS = ["queue", "host", "rookie", "veteran", "ace"] as const;

export type Opponent = (typeof OPPONENTS)[number];

/** How far one is in choosing a fight: one question each. */
export type Step = "home" | "people" | "bots" | "drills" | Opponent;

const STEPS: readonly Step[] = [
  "home",
  "people",
  "bots",
  "drills",
  ...OPPONENTS,
];

/**
 * The question that is asked now. The hangar and the dogfight in its frame have
 * one each: the hangar's goes on in the frame once that answers.
 */
export const useStep = create<{ step: Step }>()(() => ({ step: "home" }));

export const stepKeyId = (step: Step): string => `${STEP}${step}`;

/** The step that a key leads to, or null for one that leads to none. */
export const stepOn = (id: string): Step | null =>
  STEPS.find((step) => id === stepKeyId(step)) ?? null;

export const goToStep = (step: Step): void => useStep.setState({ step });

export const isOpponent = (step: Step): step is Opponent =>
  OPPONENTS.some((opponent) => opponent === step);
