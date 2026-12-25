/**
 * The order of a frame's work: where everything is first, then what is drawn
 * by it. The higher runs first, and what gives none runs after all of these.
 */
export const FIRST = { priority: 3 };
export const AT_ONCE = { priority: 2 };
/** For what reads what the jets have just been given. */
export const AFTER_JETS = { priority: 1 };
