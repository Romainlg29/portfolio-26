import type { Painter } from "@/consoles";
import { type Shade, shades } from "@/consoles/theme";

/** What a picture is drawn with. Its middle is at 0, 0. */
export type Place = { x: number; y: number };

/** The jet of the hangar from above: its right half, `x, z` in its metres. */
const HALF_JET_METERS: readonly (readonly [number, number])[] = [
  [0, -8.9],
  [0.53, -7.5],
  [0.82, -6.5],
  [1.14, -4.54],
  [1.81, -3.75],
  [2.06, -2.65],
  [2.62, -1.47],
  [2.88, -1.04],
  [6.8, 4.7],
  [6.8, 6.3],
  [6.3, 7.25],
  [3.93, 5.92],
  [2.32, 7.7],
  [1.9, 8.15],
  [1.6, 7.75],
  [0, 7.9],
];
const HALF_LENGTH_METERS = 8.525;
/** From the model's origin to half way along the jet. */
const MIDDLE_METERS = -0.375;
/** The same as shares of half its length. */
const HALF_JET = HALF_JET_METERS.map(
  ([x, z]) =>
    [x / HALF_LENGTH_METERS, (z - MIDDLE_METERS) / HALF_LENGTH_METERS] as const,
);
/** All round it, nose first. */
const JET_OUTLINE = [
  ...HALF_JET,
  ...HALF_JET.toReversed().map(([x, y]) => [-x, y] as const),
];

type JetLook = Place & {
  /** From nose to tail */
  length: number;
  /** Which way it heads, clockwise from up */
  degrees: number;
  shade: Shade;
  /** Only its edge: one that is not somebody, or not there any more */
  isHollow?: boolean;
};

/** Goes round the jet from above, for whoever then fills or cuts by it. */
export const traceJet = (
  context: CanvasRenderingContext2D,
  { x, y, length, degrees }: Omit<JetLook, "shade" | "isHollow">,
): void => {
  const half = length / 2;

  context.save();
  context.translate(x, y);
  context.rotate((degrees * Math.PI) / 180);
  for (const [across, along] of JET_OUTLINE) {
    context.lineTo(across * half, along * half);
  }
  context.closePath();
  context.restore();
};

export const jet = (
  { context }: Painter,
  { shade, isHollow = false, ...place }: JetLook,
): void => {
  context.beginPath();
  traceJet(context, place);
  context.fillStyle = shades[isHollow ? "faint" : shade];
  context.fill();
  if (!isHollow) return;

  context.save();
  context.strokeStyle = shades[shade];
  context.lineWidth = 1.4;
  context.stroke();
  context.restore();
};

type LineLook = {
  shade?: Shade;
  thickness?: number;
  /** Lengths of its dashes and gaps, for one that is not whole */
  dashes?: readonly number[];
};

/** Draws the edge of what `trace` goes along. */
export const line = (
  { context }: Painter,
  { shade = "dim", thickness = 1.4, dashes = [] }: LineLook,
  trace: (path: CanvasRenderingContext2D) => void,
): void => {
  context.save();
  context.strokeStyle = shades[shade];
  context.lineWidth = thickness;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.setLineDash([...dashes]);
  context.beginPath();
  trace(context);
  context.stroke();
  context.restore();
};

/** Fills what `trace` goes round. */
export const area = (
  { context }: Painter,
  shade: Shade,
  trace: (path: CanvasRenderingContext2D) => void,
): void => {
  context.fillStyle = shades[shade];
  context.beginPath();
  trace(context);
  context.closePath();
  context.fill();
};

type MissileLook = Place & { length: number; shade: Shade };

/** One from above, nose up, its fins at its tail and its middle. */
export const missile = (
  painter: Painter,
  { x, y, length, shade }: MissileLook,
): void => {
  const half = length / 2;
  const wide = 4;

  area(painter, shade, (path) => {
    path.moveTo(x, y - half);
    path.lineTo(x + wide, y - half + 12);
    path.lineTo(x + wide, y);
    path.lineTo(x + wide * 2.6, y + 10);
    path.lineTo(x + wide, y + 10);
    path.lineTo(x + wide, y + half - 12);
    path.lineTo(x + wide * 3, y + half);
    path.lineTo(x - wide * 3, y + half);
    path.lineTo(x - wide, y + half - 12);
    path.lineTo(x - wide, y + 10);
    path.lineTo(x - wide * 2.6, y + 10);
    path.lineTo(x - wide, y);
    path.lineTo(x - wide, y - half + 12);
  });
};

/** The four corners round what is aimed at. */
export const brackets = (
  painter: Painter,
  { x, y }: Place,
  size: number,
  shade: Shade = "bright",
): void => {
  const arm = size * 0.45;

  for (const [across, down] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    line(painter, { shade }, (path) => {
      path.moveTo(x + across * size, y + down * (size - arm));
      path.lineTo(x + across * size, y + down * size);
      path.lineTo(x + across * (size - arm), y + down * size);
    });
  }
};

/** The hills under a jet that has the sky to itself. */
export const hills = (painter: Painter): void => {
  area(painter, "line", (path) => {
    path.moveTo(-80, 45);
    path.lineTo(-52, 20);
    path.lineTo(-38, 31);
    path.lineTo(-14, 10);
    path.lineTo(12, 36);
    path.lineTo(34, 22);
    path.lineTo(80, 45);
  });
};

type Arrow = Place & { angle: number };

/** A stout one, to the right until it is turned by `angle`. */
export const arrow = (painter: Painter, { x, y, angle }: Arrow): void => {
  const { context } = painter;

  context.save();
  context.translate(x, y);
  context.rotate(angle);
  area(painter, "bright", (path) => {
    path.moveTo(26, 0);
    path.lineTo(0, -20);
    path.lineTo(0, -7);
    path.lineTo(-24, -7);
    path.lineTo(-24, 7);
    path.lineTo(0, 7);
    path.lineTo(0, 20);
  });
  context.restore();
};

/** Somebody from the front, down to the shoulders. */
export const bust = (painter: Painter, x: number): void => {
  area(painter, "body", (path) => path.arc(x, -15, 15, 0, Math.PI * 2));
  area(painter, "body", (path) => {
    path.moveTo(x - 27, 30);
    path.quadraticCurveTo(x - 27, 5, x, 5);
    path.quadraticCurveTo(x + 27, 5, x + 27, 30);
  });
};
