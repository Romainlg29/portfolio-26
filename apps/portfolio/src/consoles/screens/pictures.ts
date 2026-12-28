import type { Box, Painter } from "../Painter";
import { type Shade, shades } from "../theme";

/** Drawn in a box of 160 by 100, its middle at 0, 0. */
type Draw = (painter: Painter) => void;

const SIZE = { width: 160, height: 100 } as const;

const line = (
  { context }: Painter,
  shade: Shade,
  trace: (path: CanvasRenderingContext2D) => void,
): void => {
  context.strokeStyle = shades[shade];
  context.lineWidth = 2;
  context.beginPath();
  trace(context);
  context.stroke();
};

const area = (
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

/** A nozzle from its side, and the plume with its shock diamonds. */
const plume: Draw = (painter) => {
  area(painter, "line", (path) => {
    path.moveTo(-34, -20);
    path.quadraticCurveTo(30, -26, 76, 0);
    path.quadraticCurveTo(30, 26, -34, 20);
  });
  area(painter, "dim", (path) => {
    path.moveTo(-34, -13);
    path.quadraticCurveTo(14, -15, 50, 0);
    path.quadraticCurveTo(14, 15, -34, 13);
  });
  for (const [x, size] of [
    [-20, 10],
    [2, 8],
    [21, 6],
    [36, 4],
  ] as const) {
    area(painter, "bright", (path) => {
      path.moveTo(x - size, 0);
      path.lineTo(x, -size * 0.8);
      path.lineTo(x + size, 0);
      path.lineTo(x, size * 0.8);
    });
  }
  area(painter, "body", (path) => {
    path.moveTo(-76, -30);
    path.lineTo(-52, -30);
    path.lineTo(-34, -21);
    path.lineTo(-34, 21);
    path.lineTo(-52, 30);
    path.lineTo(-76, 30);
  });
  for (const x of [-64, -52]) {
    painter.fillBox({ x, y: -30, width: 2, height: 60 }, "faint");
  }
};

const RADIUS = 44;

/** The Earth with its parallels and meridians, in its atmosphere. */
const globe: Draw = (painter) => {
  area(painter, "line", (path) => path.arc(0, 0, RADIUS + 5, 0, Math.PI * 2));
  area(painter, "faint", (path) => path.arc(0, 0, RADIUS, 0, Math.PI * 2));
  for (const across of [0, 17, 33]) {
    line(painter, "dim", (path) =>
      path.ellipse(0, 0, across, RADIUS, 0, 0, Math.PI * 2),
    );
  }
  for (const y of [-26, 0, 26]) {
    const half = Math.sqrt(RADIUS ** 2 - y ** 2);

    line(painter, "dim", (path) => {
      path.moveTo(-half, y);
      path.lineTo(half, y);
    });
  }
  line(painter, "bright", (path) => path.arc(0, 0, RADIUS, 0, Math.PI * 2));
  area(painter, "bright", (path) => path.arc(17, -26, 5, 0, Math.PI * 2));
};

/** The hangar's arch, its lights, and the jet from its nose. */
const hangar: Draw = (painter) => {
  area(painter, "faint", (path) => {
    path.moveTo(-74, 44);
    path.lineTo(-74, -6);
    path.quadraticCurveTo(0, -78, 74, -6);
    path.lineTo(74, 44);
  });
  line(painter, "dim", (path) => {
    path.moveTo(-74, 44);
    path.lineTo(-74, -6);
    path.quadraticCurveTo(0, -78, 74, -6);
    path.lineTo(74, 44);
  });
  for (const x of [-34, 12]) {
    painter.fillBox({ x, y: -22, width: 22, height: 3 }, "bright");
  }
  area(painter, "body", (path) => {
    path.moveTo(0, 0);
    path.quadraticCurveTo(12, 4, 16, 16);
    path.lineTo(60, 24);
    path.lineTo(16, 27);
    path.quadraticCurveTo(0, 36, -16, 27);
    path.lineTo(-60, 24);
    path.lineTo(-16, 16);
    path.quadraticCurveTo(-12, 4, 0, 0);
  });
  area(painter, "screen", (path) => path.ellipse(0, 9, 6, 5, 0, 0, 7));
  for (const x of [-20, 0, 20]) {
    painter.fillBox({ x: x - 1.5, y: 28, width: 3, height: 14 }, "dim");
  }
  painter.fillBox({ x: -78, y: 43, width: 156, height: 2 }, "dim");
};

const PICTURES: Readonly<Record<string, Draw>> = {
  aeronautic: plume,
  earthkit: globe,
  portfolio: hangar,
};

/** Draws what a project is about, as large as a box has room for it. */
export const paintProjectPicture = (
  painter: Painter,
  slug: string,
  { x, y, width, height }: Box,
): void => {
  const { context } = painter;
  const scale = Math.min(width / SIZE.width, height / SIZE.height);

  context.save();
  context.translate(x + width / 2, y + height / 2);
  context.scale(scale, scale);
  PICTURES[slug]?.(painter);
  context.restore();
};
