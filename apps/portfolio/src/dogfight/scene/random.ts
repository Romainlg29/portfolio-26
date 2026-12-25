import { createRandom } from "@/sound/synthesis/random";

/** Random shares, 0 to 1, that are the same at each visit. */
export const createShares = (seed: number): (() => number) => {
  const random = createRandom(seed);

  return () => (random() + 1) / 2;
};
