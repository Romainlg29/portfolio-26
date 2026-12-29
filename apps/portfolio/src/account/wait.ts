/** Resolves with false, for a race with something that may have happened. */
export const wait = (milliseconds: number): Promise<false> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(false), milliseconds);
  });
