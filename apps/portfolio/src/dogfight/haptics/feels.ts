/** One thing that is felt in the hand. */
type Feel = Readonly<{
  /** Milliseconds on, off, on and so on */
  pattern: readonly number[];
  /** How soon the same can be felt again, from when it began */
  restMilliseconds: number;
}>;

/** From the weakest on: one that is felt gives way only to one after it. */
const NAMES = [
  "buffet",
  "gun",
  "press",
  "touchdown",
  "warning",
  "round",
  "launch",
  "struck",
  "crash",
] as const;

export type FeelName = (typeof NAMES)[number];

export const FEELS: Readonly<Record<FeelName, Feel>> = {
  // An uneven flutter, felt for as long as the air tears at the wing
  buffet: { pattern: [9, 41, 14, 66, 8, 52], restMilliseconds: 190 },
  // The gun's beat, light and even
  gun: { pattern: [12, 48, 12, 48], restMilliseconds: 120 },
  press: { pattern: [14], restMilliseconds: 40 },
  touchdown: { pattern: [60], restMilliseconds: 150 },
  // Two knocks, and a wait: nothing else has a wait in it
  warning: { pattern: [45, 70, 45], restMilliseconds: 800 },
  round: { pattern: [32], restMilliseconds: 110 },
  // The missile drops, then lights
  launch: { pattern: [25, 60, 110], restMilliseconds: 250 },
  struck: { pattern: [170, 50, 80], restMilliseconds: 300 },
  crash: { pattern: [260, 60, 160, 60, 420], restMilliseconds: 2000 },
};

export const strengthOf = (name: FeelName): number => NAMES.indexOf(name);

export const lengthOf = (name: FeelName): number => {
  let length = 0;

  for (const part of FEELS[name].pattern) length += part;

  return length;
};
