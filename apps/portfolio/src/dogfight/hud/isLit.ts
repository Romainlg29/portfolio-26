const BLINKS_A_SECOND = 3;

/** Whether what blinks is on now. */
export const isLit = (): boolean =>
  Math.floor((performance.now() / 1000) * BLINKS_A_SECOND * 2) % 2 === 0;
