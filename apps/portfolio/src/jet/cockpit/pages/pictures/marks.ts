import type { Painter } from "@/consoles";
import { type Shade, shades } from "@/consoles/theme";

/** What a picture is drawn with. Its middle is at 0, 0. */
export type Place = { x: number; y: number };

/** A jet from above, nose up: its right half, as shares of half its length. */
const HALF_JET: readonly (readonly [number, number])[] = [
  [0, -1],
  [0.05, -0.84],
  [0.09, -0.58],
  [0.2, -0.34],
  [0.25, -0.12],
  [0.7, 0.36],
  [0.7, 0.48],
  [0.36, 0.5],
  [0.34, 0.58],
  [0.52, 0.86],
  [0.5, 0.95],
  [0.24, 0.86],
  [0.2, 0.98],
  [0.09, 0.98],
  [0.05, 0.82],
  [0, 0.86],
];
/** All round it, nose first: across, then from nose to tail. */
export const JET_OUTLINE = [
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

export const jet = (
  { context }: Painter,
  { x, y, length, degrees, shade, isHollow = false }: JetLook,
): void => {
  const half = length / 2;

  context.save();
  context.translate(x, y);
  context.rotate((degrees * Math.PI) / 180);
  context.beginPath();
  for (const [across, along] of JET_OUTLINE) {
    context.lineTo(across * half, along * half);
  }
  context.closePath();
  context.fillStyle = shades[isHollow ? "faint" : shade];
  context.fill();
  if (isHollow) {
    context.strokeStyle = shades[shade];
    context.lineWidth = 1.4;
    context.stroke();
  }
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
