/** Whether there is a mouse, or anything else as fine as one. */
export const canPoint = (): boolean =>
  matchMedia("(any-pointer: fine)").matches;
