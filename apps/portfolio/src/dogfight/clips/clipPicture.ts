export type Size = { width: number; height: number };

const SHORT_SIDE = { fine: 1080, usual: 720 };
/** Finer than this, a phone has no memory for it. */
const MOST_PIXEL_RATIO = 2;

/** As wide as a television, or as tall as a phone that is held upright. */
export const clipSizeFor = (window: Size, isFine: boolean): Size => {
  const short = isFine ? SHORT_SIDE.fine : SHORT_SIDE.usual;
  const long = (short * 16) / 9;

  return window.height > window.width
    ? { width: short, height: long }
    : { width: long, height: short };
};

/** How fine the scene is to be drawn for a clip to be filled by it. */
export const pixelRatioFor = (window: Size, clip: Size): number =>
  Math.min(
    Math.max(clip.width / window.width, clip.height / window.height),
    MOST_PIXEL_RATIO,
  );

/** The middle of a picture that has the shape of the clip, as large as it goes. */
export const cropOf = (
  picture: Size,
  clip: Size,
): Size & { left: number; top: number } => {
  const scale = Math.min(
    picture.width / clip.width,
    picture.height / clip.height,
  );
  const width = clip.width * scale;
  const height = clip.height * scale;

  return {
    width,
    height,
    left: (picture.width - width) / 2,
    top: (picture.height - height) / 2,
  };
};
