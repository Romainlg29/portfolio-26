/** How high the floor is: the jet's own middle is at 0. */
export const FLOOR_METERS = -2.426;

/** What the main camera draws. Of the others 1 and 2 are a headset's eyes. */
export const MAIN_LAYER = 0;
/** What only the floor's reflection draws. */
export const REFLECTION_LAYER = 3;
/** What hides a lamp besides what the reflection shows: the floor. */
export const SCREEN_LAYER = 4;
/** What is laid out for the window, and only its own camera draws. */
export const WINDOW_LAYER = 5;
