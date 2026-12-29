/** The strips there are of the picture, each a canvas right under what it repeats. */
const strips = new Set<HTMLCanvasElement>();
/** Fine enough for what is seen through glass, and little to copy. */
const PIXEL_RATIO = 1.5;
/** Asks the scene for a frame, for a strip that has just come. */
let askFrame = (): void => {};

/**
 * Whether the glass has to be given the picture behind it. Chrome bends what is behind an
 * element by itself. Elsewhere Glisse draws it bent, from a canvas that it reads when it
 * likes, and the hangar's own is empty as soon as it is shown.
 */
export const needsMirror = (userAgent: string): boolean =>
  !/Chrom(?:e|ium)\//.test(userAgent);

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** The part of a picture that a strip lies over, in the picture's own pixels. */
export const partUnder = (
  strip: Box,
  shown: Box,
  pixels: { width: number; height: number },
): readonly [x: number, y: number, width: number, height: number] => {
  const across = pixels.width / shown.width;
  const down = pixels.height / shown.height;

  return [
    (strip.left - shown.left) * across,
    (strip.top - shown.top) * down,
    strip.width * across,
    strip.height * down,
  ];
};

const copyTo = (strip: HTMLCanvasElement, picture: HTMLCanvasElement): void => {
  const box = strip.getBoundingClientRect();
  const shown = picture.getBoundingClientRect();
  const width = Math.round(box.width * PIXEL_RATIO);
  const height = Math.round(box.height * PIXEL_RATIO);

  if (width === 0 || height === 0 || shown.width === 0) return;

  // Setting it empties it, even to what it was
  if (strip.width !== width) strip.width = width;
  if (strip.height !== height) strip.height = height;

  strip
    .getContext("2d", { alpha: false })
    ?.drawImage(
      picture,
      ...partUnder(box, shown, picture),
      0,
      0,
      width,
      height,
    );
};

/** Has a strip follow the picture. Returns how to stop it. */
export const addStrip = (strip: HTMLCanvasElement): (() => void) => {
  strips.add(strip);
  askFrame();

  return () => void strips.delete(strip);
};

/** Has a scene draw for the strips that come. Returns how to stop it. */
export const feedStrips = (ask: () => void): (() => void) => {
  askFrame = ask;

  return () => {
    askFrame = () => {};
  };
};

/** Copies what was just drawn. It must be asked in the frame that drew it. */
export const copyPicture = (picture: HTMLCanvasElement): void => {
  for (const strip of strips) copyTo(strip, picture);
};
