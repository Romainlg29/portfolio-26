import type { Painter } from "@/consoles";
import { area, brackets, hills, jet, line, missile } from "./marks";

type Draw = (painter: Painter) => void;

/** A tight turn away, and one behind who flies wide. */
export const breakTurn: Draw = (painter) => {
  line(painter, { shade: "bright", thickness: 2.4 }, (path) => {
    path.moveTo(-8, 42);
    path.bezierCurveTo(-8, 0, 14, -14, 48, -14);
  });
  line(painter, { shade: "threat", dashes: [5, 5] }, (path) => {
    path.moveTo(-26, 30);
    path.bezierCurveTo(-26, -20, -18, -30, 0, -40);
  });
  jet(painter, { x: 50, y: -14, length: 36, degrees: 96, shade: "bright" });
  jet(painter, { x: -26, y: 26, length: 34, degrees: 2, shade: "threat" });
};

/** Over another one's turn, and down behind it. */
export const yoYo: Draw = (painter) => {
  line(painter, { shade: "threat", dashes: [5, 5] }, (path) => {
    path.moveTo(-60, 26);
    path.quadraticCurveTo(0, 34, 50, 4);
  });
  line(painter, { shade: "bright", thickness: 2.4 }, (path) => {
    path.moveTo(-62, 34);
    path.bezierCurveTo(-30, 26, -22, -34, 0, -32);
    path.bezierCurveTo(14, -31, 14, -8, 24, 6);
  });
  jet(painter, { x: -4, y: -32, length: 32, degrees: 84, shade: "bright" });
  jet(painter, { x: 54, y: 2, length: 32, degrees: 58, shade: "threat" });
};

/** Each on a circle of its own. */
export const twoCircle: Draw = (painter) => {
  painter.ring({ x: -34, y: 0 }, 30, "bright");
  painter.ring({ x: 34, y: 0 }, 30, "threat");
  jet(painter, { x: -34, y: -30, length: 28, degrees: -90, shade: "bright" });
  jet(painter, { x: 34, y: 30, length: 28, degrees: 90, shade: "threat" });
};

/** Both on the same one, nose to nose. */
export const oneCircle: Draw = (painter) => {
  line(painter, { shade: "bright", thickness: 2.2 }, (path) =>
    path.arc(0, 0, 36, Math.PI * 0.9, Math.PI * 1.42),
  );
  line(painter, { shade: "threat", thickness: 2.2 }, (path) =>
    path.arc(0, 0, 36, Math.PI * 1.58, Math.PI * 2.1),
  );
  line(painter, { shade: "line", dashes: [4, 5] }, (path) =>
    path.arc(0, 0, 36, Math.PI * 0.1, Math.PI * 0.9),
  );
  jet(painter, { x: -20, y: -30, length: 30, degrees: 58, shade: "bright" });
  jet(painter, { x: 20, y: -30, length: 30, degrees: -58, shade: "threat" });
};

/** Lights that fall behind, and draw a missile off. */
export const flares: Draw = (painter) => {
  jet(painter, { x: 0, y: -22, length: 42, degrees: 0, shade: "bright" });
  for (const [x, y, size] of [
    [-22, 8, 7],
    [22, 8, 7],
    [-42, 26, 5],
    [42, 26, 5],
  ] as const) {
    painter.star({ x, y }, size, "bright");
    line(painter, { shade: "dim", dashes: [3, 4] }, (path) => {
      path.moveTo(x * 0.25, 0);
      path.lineTo(x * 0.8, y - 5);
    });
  }
  missile(painter, { x: 0, y: 28, length: 30, shade: "threat" });
};

/** Two ways that cross again and again. */
export const scissors: Draw = (painter) => {
  for (const [side, shade] of [
    [1, "bright"],
    [-1, "threat"],
  ] as const) {
    line(painter, { shade, thickness: 2 }, (path) => {
      path.moveTo(-66, side * 14);
      path.bezierCurveTo(-46, side * 14, -46, -side * 18, -22, -side * 18);
      path.bezierCurveTo(2, -side * 18, 2, side * 18, 26, side * 18);
    });
  }
  jet(painter, { x: 36, y: 16, length: 30, degrees: 78, shade: "bright" });
  jet(painter, { x: 58, y: -16, length: 30, degrees: 102, shade: "threat" });
};

/** A missile that comes round to who is behind. */
export const overShoulder: Draw = (painter) => {
  jet(painter, { x: -34, y: -10, length: 40, degrees: 0, shade: "bright" });
  line(painter, { shade: "bright", dashes: [5, 4], thickness: 2 }, (path) => {
    path.moveTo(-20, -14);
    path.bezierCurveTo(-8, -52, 34, -44, 40, 4);
  });
  jet(painter, { x: 42, y: 24, length: 34, degrees: 180, shade: "threat" });
  brackets(painter, { x: 42, y: 24 }, 21, "threat");
};

/** Square across a beam. */
export const notch: Draw = (painter) => {
  area(painter, "line", (path) => {
    path.moveTo(0, 40);
    path.lineTo(-56, -36);
    path.lineTo(56, -36);
  });
  jet(painter, { x: 0, y: 32, length: 28, degrees: 0, shade: "threat" });
  jet(painter, { x: 4, y: -18, length: 42, degrees: 90, shade: "bright" });
  line(painter, { shade: "dim", dashes: [2, 5], thickness: 3 }, (path) => {
    path.moveTo(-24, -18);
    path.lineTo(-60, -18);
  });
};

/** A missile far ahead of its jet, which turns aside. */
export const longShot: Draw = (painter) => {
  jet(painter, { x: -24, y: 26, length: 36, degrees: 48, shade: "bright" });
  line(painter, { shade: "bright", dashes: [6, 5] }, (path) => {
    path.moveTo(-44, 34);
    path.lineTo(-44, -2);
  });
  missile(painter, { x: -44, y: -18, length: 30, shade: "bright" });
  jet(painter, { x: 44, y: -28, length: 24, degrees: 200, shade: "threat" });
  brackets(painter, { x: 44, y: -28 }, 15, "threat");
};

/** Nose to the sky, and still going ahead. */
export const cobra: Draw = (painter) => {
  line(painter, { shade: "dim", dashes: [5, 5] }, (path) => {
    path.moveTo(-70, 24);
    path.lineTo(64, 24);
  });
  jet(painter, { x: -52, y: 24, length: 26, degrees: 90, shade: "dim" });
  jet(painter, { x: -14, y: 12, length: 34, degrees: 40, shade: "dim" });
  jet(painter, { x: 30, y: -2, length: 52, degrees: -8, shade: "bright" });
};

/** Between two slopes. */
export const canyon: Draw = (painter) => {
  hills(painter);
  for (const side of [-1, 1]) {
    area(painter, "line", (path) => {
      path.moveTo(side * 80, -40);
      path.lineTo(side * 56, -28);
      path.lineTo(side * 34, 8);
      path.lineTo(side * 24, 45);
      path.lineTo(side * 80, 45);
    });
  }
  painter.ring({ x: 0, y: 4 }, 24, "bright");
  jet(painter, { x: 0, y: 6, length: 26, degrees: 0, shade: "bright" });
};
