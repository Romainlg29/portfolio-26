import { type ShapeName, SHAPES } from "@/shell/shapes";

/** Where something is on a canvas, in its own units. */
export type GlassBox = { x: number; y: number; width: number; height: number };

/** Only dimmed: nothing is blurred behind it, and nothing shines on it. */
const LOOKS = {
  /** A window, or a few words by themselves */
  panel: "rgba(12, 14, 16, 0.82)",
  /** What can be pressed on one */
  key: "rgba(255, 255, 255, 0.1)",
  lit: "rgba(255, 255, 255, 0.32)",
  main: "rgba(241, 243, 245, 0.92)",
  mainLit: "#ffffff",
} as const;

export type GlassLook = keyof typeof LOOKS;

export const GLASS_INK = {
  bright: "#ffffff",
  dim: "rgba(235, 240, 245, 0.62)",
  dark: "#050607",
} as const;

/** The typeface of the page's own glass (`--glass-words`). */
const WORDS = 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

export const glassFont = (size: number, weight = 510): string =>
  `${weight} ${size}px ${WORDS}`;

/** What icons are drawn on, along each side. */
const SHAPE_SIDE = 256;

const RIM = "rgba(255, 255, 255, 0.18)";

const trace = (
  context: CanvasRenderingContext2D,
  { x, y, width, height }: GlassBox,
  radius: number,
): void => {
  context.beginPath();
  context.roundRect(x, y, width, height, Math.min(radius, height / 2));
};

/** Draws the edge of a piece of glass, just inside it. */
export const paintRim = (
  context: CanvasRenderingContext2D,
  { x, y, width, height }: GlassBox,
  radius: number,
  thickness: number,
): void => {
  const half = thickness / 2;
  trace(
    context,
    {
      x: x + half,
      y: y + half,
      width: width - thickness,
      height: height - thickness,
    },
    radius - half,
  );
  context.lineWidth = thickness;
  context.strokeStyle = RIM;
  context.stroke();
};

/** Paints a piece of glass, round at its ends or its corners. */
export const paintGlass = (
  context: CanvasRenderingContext2D,
  box: GlassBox,
  radius: number,
  look: GlassLook = "panel",
): void => {
  trace(context, box, radius);
  context.fillStyle = LOOKS[look];
  context.fill();
};

const outlines = new Map<ShapeName, Path2D>();

const outlineOf = (shape: ShapeName): Path2D => {
  const known = outlines.get(shape) ?? new Path2D(SHAPES[shape]);

  outlines.set(shape, known);

  return known;
};

/** Paints an icon round a point, in the ink that is chosen. */
export const paintShape = (
  context: CanvasRenderingContext2D,
  shape: ShapeName,
  { x, y, size }: { x: number; y: number; size: number },
): void => {
  const scale = size / SHAPE_SIDE;

  context.save();
  context.translate(x - size / 2, y - size / 2);
  context.scale(scale, scale);
  context.fill(outlineOf(shape));
  context.restore();
};

/** Leaves only a rounded window of what is painted, and lets a little through. */
export const cutWindow = (
  context: CanvasRenderingContext2D,
  box: GlassBox,
  radius: number,
  share: number,
): void => {
  context.globalCompositeOperation = "destination-in";
  context.fillStyle = `rgba(0, 0, 0, ${share})`;
  trace(context, box, radius);
  context.fill();
  context.globalCompositeOperation = "source-over";
};
