import type { Painter } from "@/consoles";
import { area, line } from "./marks";

type Draw = (painter: Painter) => void;

const CORD = { shade: "body", thickness: 5 } as const;

/** The desk's cable, in the jet or beside it. */
const cable =
  (gap: number): Draw =>
  (painter) => {
    line(painter, CORD, (path) => {
      path.moveTo(-52, 26);
      path.quadraticCurveTo(-46, 0, -30 - gap, 0);
    });
    area(painter, "bright", (path) =>
      path.roundRect(-30 - gap, -14, 24, 28, 5),
    );
    for (const y of [-7, 7]) {
      painter.fillBox(
        { x: -6 - gap, y: y - 2.5, width: 14, height: 5 },
        "bright",
      );
    }
    area(painter, "dim", (path) => path.roundRect(8 + gap, -20, 34, 40, 6));
    for (const y of [-7, 7]) {
      painter.fillBox(
        { x: 8 + gap, y: y - 3.5, width: 14, height: 7 },
        "screen",
      );
    }
  };

export const plugged = cable(0);
export const unplugged = cable(9);

export const battery: Draw = (painter) => {
  area(painter, "body", (path) => path.roundRect(-40, -20, 80, 48, 6));
  for (const x of [-28, 12]) {
    painter.fillBox({ x, y: -30, width: 16, height: 10 }, "body");
  }
  painter.fillBox({ x: -30, y: 2, width: 18, height: 5 }, "screen");
  painter.fillBox({ x: 11, y: 2, width: 18, height: 5 }, "screen");
  painter.fillBox({ x: 17.5, y: -4.5, width: 5, height: 18 }, "screen");
};

/** The small turbine: what it breathes in on the left, and out on the right. */
export const auxiliary: Draw = (painter) => {
  area(painter, "body", (path) => {
    path.moveTo(-36, -26);
    path.lineTo(6, -14);
    path.lineTo(36, -20);
    path.lineTo(36, 20);
    path.lineTo(6, 14);
    path.lineTo(-36, 26);
  });
  for (const x of [-26, -14, -2]) {
    painter.fillBox({ x, y: -14, width: 4, height: 28 }, "screen");
  }
  for (const y of [-10, 0, 10]) {
    line(painter, { shade: "threat", thickness: 4 }, (path) => {
      path.moveTo(42, y);
      path.lineTo(52, y);
    });
  }
};

/** A switch with its lever up. */
export const master: Draw = (painter) => {
  area(painter, "line", (path) => path.roundRect(-22, -4, 44, 40, 6));
  painter.ring({ x: 0, y: 14 }, 12, "body");
  line(painter, { shade: "bright", thickness: 9 }, (path) => {
    path.moveTo(0, 14);
    path.lineTo(0, -30);
  });
};

/** Both nozzles from behind, the one that is meant lit. */
const nozzle =
  (lit: readonly number[]): Draw =>
  (painter) => {
    for (const x of [-24, 24]) {
      const isLit = lit.includes(Math.sign(x));

      line(painter, { shade: isLit ? "bright" : "dim", thickness: 4 }, (path) =>
        path.arc(x, 0, 20, 0, Math.PI * 2),
      );
      area(painter, isLit ? "threat" : "line", (path) =>
        path.arc(x, 0, 12, 0, Math.PI * 2),
      );
    }
  };

export const firstEngine = nozzle([-1]);
export const secondEngine = nozzle([1]);
export const bothEngines = nozzle([-1, 1]);

/** The lever, pulled back. */
export const throttle: Draw = (painter) => {
  area(painter, "line", (path) => path.roundRect(-46, 14, 92, 14, 7));
  line(painter, { shade: "body", thickness: 7 }, (path) => {
    path.moveTo(4, 21);
    path.lineTo(-20, -14);
  });
  area(painter, "bright", (path) => path.roundRect(-40, -30, 36, 18, 7));
};

/** A hand's finger on what is looked for. */
export const pointer: Draw = (painter) => {
  painter.ring({ x: -8, y: -16 }, 20, "body");
  painter.ring({ x: -8, y: -16 }, 10, "bright");
  area(painter, "bright", (path) => {
    path.moveTo(-8, -16);
    path.lineTo(32, 10);
    path.lineTo(15, 14);
    path.lineTo(26, 34);
    path.lineTo(17, 39);
    path.lineTo(6, 19);
    path.lineTo(-6, 31);
  });
};
