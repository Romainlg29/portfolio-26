/**
 * The order of a frame's work: where everything is first, then what is drawn
 * by it. None is above zero, or React Three Fiber would leave the drawing to us.
 */
export const FIRST = -3;
export const AT_ONCE = -2;
/** For what reads what the jets have just been given. */
export const AFTER_JETS = -1;
