export type Size = { width: number; height: number };
export type Frame = Size & { left: number; top: number };

export const SHAPES = ["wide", "tall", "square"] as const;

/** A television's, that of a phone held upright, or neither. */
export type ClipShape = (typeof SHAPES)[number];

const SHORT_SIDE = { fine: 1080, usual: 720 };
/** Finer than this, a phone has no memory for the whole window. */
const MOST_PIXEL_RATIO = 2;
const MOST_PIXELS = 2_500_000;

export const windowSize = (): Size => ({
  width: innerWidth,
  height: innerHeight,
});

/** The shape that fills the window best. */
export const shapeFor = ({ width, height }: Size): ClipShape =>
  height > width ? "tall" : "wide";

export const clipSizeFor = ({
  shape,
  isFine,
}: {
  shape: ClipShape;
  isFine: boolean;
}): Size => {
  const short = isFine ? SHORT_SIDE.fine : SHORT_SIDE.usual;
  const long = (short * 16) / 9;

  return {
    width: shape === "wide" ? long : short,
    height: shape === "tall" ? long : short,
  };
};

/** The middle of an area, as large as something of that shape goes into it. */
export const fitFrame = (
  { width, height, left = 0, top = 0 }: Size & Partial<Frame>,
  clip: Size,
): Frame => {
  const scale = Math.min(width / clip.width, height / clip.height);
  const fitted = { width: clip.width * scale, height: clip.height * scale };

  return {
    ...fitted,
    left: left + (width - fitted.width) / 2,
    top: top + (height - fitted.height) / 2,
  };
};

/** How fine the window is to be drawn for a clip to be filled by its frame. */
export const pixelRatioFor = (window: Size, clip: Size): number => {
  const most = Math.sqrt(MOST_PIXELS / (window.width * window.height));

  return Math.min(
    clip.width / fitFrame(window, clip).width,
    Math.max(most, MOST_PIXEL_RATIO),
  );
};
