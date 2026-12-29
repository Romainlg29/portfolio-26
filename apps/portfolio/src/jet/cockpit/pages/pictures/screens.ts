import type { Painter } from "@/consoles";
import { area, jet, line } from "./marks";

type Draw = (painter: Painter) => void;

/** The plan: a route over it, and the jet at its start. */
export const map: Draw = (painter) => {
  painter.fillBox({ x: -46, y: -32, width: 92, height: 64 }, "line");
  line(painter, { shade: "body", thickness: 3, dashes: [6, 7] }, (path) => {
    path.moveTo(-26, 16);
    path.lineTo(0, -12);
    path.lineTo(32, -18);
  });
  area(painter, "threat", (path) => path.arc(32, -18, 6, 0, Math.PI * 2));
  jet(painter, { x: -28, y: 16, length: 26, degrees: 45, shade: "bright" });
};

export const shield: Draw = (painter) => {
  area(painter, "body", (path) => {
    path.moveTo(0, -38);
    path.quadraticCurveTo(16, -26, 32, -26);
    path.quadraticCurveTo(34, 20, 0, 38);
    path.quadraticCurveTo(-34, 20, -32, -26);
    path.quadraticCurveTo(-16, -26, 0, -38);
  });
  jet(painter, { x: 0, y: -1, length: 40, degrees: 0, shade: "screen" });
};

const START = Math.PI * 0.85;
const END = Math.PI * 2.15;

/** A dial, well up. */
export const gauge: Draw = (painter) => {
  line(painter, { shade: "dim", thickness: 6 }, (path) =>
    path.arc(0, 8, 34, START, END),
  );
  line(painter, { shade: "bright", thickness: 6 }, (path) =>
    path.arc(0, 8, 34, START, Math.PI * 1.7),
  );
  line(painter, { shade: "bright", thickness: 4 }, (path) => {
    path.moveTo(0, 8);
    path.lineTo(14, -12);
  });
};

export const bulb: Draw = (painter) => {
  area(painter, "bright", (path) => {
    path.arc(0, -10, 24, Math.PI * 0.8, Math.PI * 2.2);
    path.lineTo(10, 20);
    path.lineTo(-10, 20);
  });
  painter.fillBox({ x: -10, y: 24, width: 20, height: 5 }, "body");
  painter.fillBox({ x: -7, y: 32, width: 14, height: 5 }, "body");
};

/** The sky over the ground, a little aslant. */
export const horizon: Draw = (painter) => {
  area(painter, "body", (path) => path.arc(0, 0, 36, 0, Math.PI * 2));
  area(painter, "line", (path) => path.arc(0, 0, 36, -0.25, Math.PI - 0.25));
  line(painter, { shade: "bright", thickness: 5 }, (path) => {
    path.moveTo(-24, 0);
    path.lineTo(-9, 0);
    path.lineTo(0, 9);
    path.lineTo(9, 0);
    path.lineTo(24, 0);
  });
};

/** One screen with two pages. */
export const split: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 4 }, (path) =>
    path.rect(-46, -28, 92, 56),
  );
  line(painter, { shade: "bright", thickness: 4 }, (path) => {
    path.moveTo(0, -28);
    path.lineTo(0, 28);
  });
  line(painter, { shade: "bright", thickness: 4 }, (path) =>
    path.arc(-23, 0, 12, 0, Math.PI * 2),
  );
  area(painter, "bright", (path) => {
    path.rect(12, -12, 22, 5);
    path.rect(12, -2, 22, 5);
    path.rect(12, 8, 14, 5);
  });
};

/** Round, and back to where it was. */
export const reset: Draw = (painter) => {
  line(painter, { shade: "bright", thickness: 6 }, (path) =>
    path.arc(0, 0, 28, -Math.PI * 0.35, Math.PI * 1.25),
  );
  area(painter, "bright", (path) => {
    path.moveTo(-34, -30);
    path.lineTo(-6, -27);
    path.lineTo(-25, -5);
  });
};
