/** The same numbers at each visit, 0 to 1: `Math.random` takes no seed. */
export const createRandom = (seed: number): (() => number) => {
  let state = seed;

  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;

    return state / 2 ** 32;
  };
};
