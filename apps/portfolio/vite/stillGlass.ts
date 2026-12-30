import type { Plugin } from "vite";

const GLISSE = /\/node_modules\/glisse\/dist\/index\.js$/;
/** The end of what tells two pictures of the same element apart: for a canvas, by the frame. */
const EACH_FRAME = "shot ?? media.currentTime : frame;";
const EACH_COPY = "shot ?? media.currentTime : media.copies ?? frame;";

/**
 * Has Glisse draw its glass again when the canvas behind it was painted, as its count of
 * `copies` says, and not for each frame of the screen. Glisse 1.0.2 cannot be told.
 */
export const letGlassRest = (code: string): string => {
  if (code.split(EACH_FRAME).length !== 2) {
    throw new Error(
      "Glisse is not as `stillGlass` knows it: is it still needed?",
    );
  }

  return code.replace(EACH_FRAME, EACH_COPY);
};

export const stillGlass = (): Plugin => ({
  name: "still-glass",
  // In development it only draws more often
  apply: "build",
  transform: {
    filter: { id: GLISSE },
    handler: (code) => ({ code: letGlassRest(code), map: null }),
  },
});
