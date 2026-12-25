/** Of the stick's and the pedals' travel, the most their neutral moves. */
const MOST_TRIM = 0.2;
/** Nearer the middle than this, a knob is in it. */
const MIDDLE = 0.01;

/** Where a trim knob puts the neutral, to the right. */
export const trimOf = (knobShare = 0.5): number => {
  const share = knobShare * 2 - 1;

  return Math.abs(share) < MIDDLE ? 0 : share * MOST_TRIM;
};

/** A trim in words, by its knob: by how much of its travel, and which way. */
export const readTrim = (knobShare: number): string => {
  const trim = trimOf(knobShare);
  const percent = Math.round(Math.abs(trim / MOST_TRIM) * 100);

  if (percent === 0) return "Neutral";

  return `${trim < 0 ? "Left" : "Right"} ${percent} %`;
};
