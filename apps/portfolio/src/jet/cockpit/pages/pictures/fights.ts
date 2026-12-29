import type { Painter } from "@/consoles";
import { area, brackets, hills, jet, line } from "./marks";

type Draw = (painter: Painter) => void;

/** Two that come at each other. */
export const people: Draw = (painter) => {
  line(painter, { shade: "line", dashes: [3, 5] }, (path) => {
    path.moveTo(-14, 0);
    path.lineTo(14, 0);
  });
  jet(painter, { x: -40, y: 0, length: 56, degrees: 90, shade: "bright" });
  jet(painter, { x: 40, y: 0, length: 56, degrees: -90, shade: "threat" });
};

/** Many, each at another. */
export const rooms: Draw = (painter) => {
  painter.ring({ x: 0, y: 0 }, 12, "line");
  for (const [index, degrees] of [20, 80, 140, 200, 260, 320].entries()) {
    const radians = (degrees * Math.PI) / 180;

    jet(painter, {
      x: Math.sin(radians) * 50,
      y: -Math.cos(radians) * 28,
      length: 28,
      degrees: degrees + 180,
      shade: index === 3 ? "bright" : index % 2 === 0 ? "threat" : "body",
    });
  }
};

/** One in the sights, with nobody in it. */
export const bots: Draw = (painter) => {
  painter.ring({ x: 0, y: 0 }, 37, "line");
  brackets(painter, { x: 0, y: 0 }, 30);
  jet(painter, {
    x: 0,
    y: 0,
    length: 48,
    degrees: 35,
    shade: "threat",
    isHollow: true,
  });
};

const paintLoop = (painter: Painter): void =>
  line(painter, { shade: "dim", dashes: [4, 4] }, (path) => {
    path.moveTo(-72, 4);
    path.bezierCurveTo(-10, 14, 34, -8, 14, -30);
    path.bezierCurveTo(-4, -46, -30, -18, 6, -4);
    path.quadraticCurveTo(22, 1, 40, -8);
  });

/** A loop over the hills. */
export const playground: Draw = (painter) => {
  hills(painter);
  paintLoop(painter);
  jet(painter, { x: 52, y: -14, length: 36, degrees: 65, shade: "bright" });
};

export const free: Draw = (painter) => {
  hills(painter);
  line(painter, { dashes: [4, 4] }, (path) => {
    path.moveTo(-70, 8);
    path.quadraticCurveTo(-34, 4, -14, -12);
  });
  jet(painter, { x: 4, y: -20, length: 42, degrees: 58, shade: "bright" });
};

/** Three that keep to their line. */
export const drones: Draw = (painter) => {
  jet(painter, { x: 0, y: 28, length: 32, degrees: 0, shade: "bright" });
  for (const x of [-48, 0, 48]) {
    const y = x === 0 ? -26 : -14;

    brackets(painter, { x, y }, 13, x === 0 ? "bright" : "dim");
    area(painter, "threat", (path) => {
      path.moveTo(x, y - 7);
      path.lineTo(x + 7, y);
      path.lineTo(x, y + 7);
      path.lineTo(x - 7, y);
    });
  }
};

/** One that weaves, and leaves flares behind. */
export const bandit: Draw = (painter) => {
  line(painter, { dashes: [4, 4] }, (path) => {
    path.moveTo(-70, 26);
    path.bezierCurveTo(-46, -46, -28, 56, 0, 6);
    path.quadraticCurveTo(10, -14, 26, -16);
  });
  for (const [x, y] of [
    [-30, 28],
    [-8, 32],
    [10, 18],
  ] as const) {
    painter.star({ x, y }, 5, "bright");
  }
  jet(painter, { x: 42, y: -16, length: 42, degrees: 80, shade: "threat" });
};

/** Both on one circle, each after the other's tail. */
export const dogfight: Draw = (painter) => {
  line(painter, { dashes: [5, 5] }, (path) => path.arc(0, 0, 32, 0, 7));
  jet(painter, { x: -32, y: 0, length: 40, degrees: 8, shade: "bright" });
  jet(painter, { x: 32, y: 0, length: 40, degrees: 188, shade: "threat" });
};

/** Far from each other: a beam, and a missile on its way. */
export const bvr: Draw = (painter) => {
  area(painter, "line", (path) => {
    path.moveTo(-56, 0);
    path.arc(-56, 0, 132, -0.235, 0.235);
  });
  for (const reach of [44, 74, 104, 132]) {
    line(painter, { shade: "dim", thickness: 0.8 }, (path) =>
      path.arc(-56, 0, reach, -0.235, 0.235),
    );
  }
  line(painter, { shade: "body", dashes: [3, 4] }, (path) => {
    path.moveTo(-46, 0);
    path.quadraticCurveTo(-14, -14, 14, -9);
  });
  area(painter, "bright", (path) => {
    path.moveTo(26, -7);
    path.lineTo(14, -12);
    path.lineTo(13, -6);
  });
  jet(painter, { x: -62, y: 0, length: 30, degrees: 90, shade: "bright" });
  jet(painter, { x: 66, y: 0, length: 22, degrees: -90, shade: "threat" });
};

/** Close behind the other one, whose jet flies into the rounds. */
export const guns: Draw = (painter) => {
  const mark = { x: 34, y: -16 };

  for (const [x, y] of [
    [-44, 22],
    [-38, 28],
  ] as const) {
    line(painter, { shade: "body", thickness: 2, dashes: [9, 7] }, (path) => {
      path.moveTo(x, y);
      path.lineTo(mark.x - 6, mark.y + 4);
    });
  }
  painter.ring(mark, 25, "bright");
  jet(painter, { ...mark, length: 34, degrees: 80, shade: "threat" });
  jet(painter, { x: -54, y: 32, length: 40, degrees: 62, shade: "bright" });
};
