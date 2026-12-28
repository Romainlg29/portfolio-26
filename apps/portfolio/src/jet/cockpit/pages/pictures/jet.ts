import type { Painter } from "@/consoles";
import { area, line, missile } from "./marks";

type Draw = (painter: Painter) => void;

/** Two missiles, a long and a short one, and a bomb. */
export const weapons: Draw = (painter) => {
  missile(painter, { x: -34, y: 0, length: 80, shade: "bright" });
  missile(painter, { x: 0, y: 9, length: 62, shade: "body" });
  area(painter, "threat", (path) => {
    path.moveTo(26, 40);
    path.lineTo(26, 0);
    path.quadraticCurveTo(26, -18, 34, -28);
    path.quadraticCurveTo(42, -18, 42, 0);
    path.lineTo(42, 40);
  });
  area(painter, "body", (path) => {
    path.moveTo(20, 40);
    path.lineTo(26, 26);
    path.lineTo(42, 26);
    path.lineTo(48, 40);
  });
};

const BLADES = 14;

/** An engine from its front: the fan in its ring. */
export const engine: Draw = (painter) => {
  line(painter, { shade: "bright", thickness: 4 }, (path) =>
    path.arc(0, 0, 40, 0, 7),
  );
  for (let i = 0; i < BLADES; i += 1) {
    const from = (i * Math.PI * 2) / BLADES;

    area(painter, i % 2 === 0 ? "body" : "dim", (path) => {
      path.moveTo(Math.cos(from) * 10, Math.sin(from) * 10);
      path.quadraticCurveTo(
        Math.cos(from + 0.1) * 26,
        Math.sin(from + 0.1) * 26,
        Math.cos(from + 0.45) * 35,
        Math.sin(from + 0.45) * 35,
      );
      path.arc(0, 0, 35, from + 0.45, from + 0.78);
    });
  }
  area(painter, "bright", (path) => path.arc(0, 0, 10, 0, 7));
};
