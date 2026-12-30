import type { Plugin } from "vite";

type Fix = {
  /** Which file of which library */
  file: RegExp;
  before: string;
  after: string;
};

/**
 * What is changed in a library as the site is built, as its own version cannot be told:
 *
 * - Glisse 1.0.2 draws its glass for each frame of the screen when a canvas is behind it.
 *   It goes by how often the canvas was painted, where that is counted in `copies`.
 * - three 0.187 makes an array for each corner whose numbers it has to space out, a
 *   million for the jets: a third of a second in one frame. They are copied by themselves.
 */
export const FIXES = {
  stillGlass: {
    file: /\/node_modules\/glisse\/dist\/index\.js$/,
    before: "shot ?? media.currentTime : frame;",
    after: "shot ?? media.currentTime : media.copies ?? frame;",
  },
  quickPadding: {
    file: /\/three\/src\/renderers\/webgpu\/utils\/WebGPUAttributeUtils\.js$/,
    before:
      "paddedArray.set( array.subarray( i * itemSize, i * itemSize + itemSize ), i * paddedItemSize );",
    after:
      "for ( let j = 0; j < itemSize; j ++ ) paddedArray[ i * paddedItemSize + j ] = array[ i * itemSize + j ];",
  },
} as const satisfies Record<string, Fix>;

export const applyFix = (code: string, { before, after }: Fix): string => {
  if (code.split(before).length !== 2) {
    throw new Error(`A library no longer has "${before}": see FIXES`);
  }

  return code.replace(before, after);
};

export const libraryFixes = (): Plugin[] =>
  Object.entries(FIXES).map(([name, fix]) => ({
    name: `library-fix-${name}`,
    // In development they are only slower
    apply: "build",
    transform: {
      filter: { id: fix.file },
      handler: (code) => ({ code: applyFix(code, fix), map: null }),
    },
  }));
