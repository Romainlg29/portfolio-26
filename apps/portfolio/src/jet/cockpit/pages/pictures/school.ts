import type { Painter } from "@/consoles";
import { area, brackets, hills, jet, line } from "./marks";

type Draw = (painter: Painter) => void;

/** A pilot's wings, under a star. */
export const school: Draw = (painter) => {
  for (const side of [-1, 1]) {
    for (const [index, reach] of [66, 54, 40].entries()) {
      const y = 2 + index * 9;

      area(painter, index === 0 ? "bright" : "body", (path) => {
        path.moveTo(side * 12, y);
        path.lineTo(side * reach, y - 6);
        path.lineTo(side * (reach - 8), y + 2);
        path.lineTo(side * 12, y + 7);
      });
    }
  }
  painter.star({ x: 0, y: -16 }, 20, "bright");
};

/** A page of a calendar, with a ring to fly through on it. */
export const daily: Draw = (painter) => {
  line(painter, { shade: "line", thickness: 3 }, (path) => {
    path.roundRect(-34, -30, 68, 64, 6);
    path.moveTo(-18, -38);
    path.lineTo(-18, -24);
    path.moveTo(18, -38);
    path.lineTo(18, -24);
  });
  area(painter, "body", (path) => path.rect(-32, -22, 64, 8));
  painter.star({ x: 0, y: 10 }, 16, "bright");
};

/** A padlock. */
export const locked: Draw = (painter) => {
  line(painter, { shade: "dim", thickness: 5 }, (path) => {
    path.arc(0, -8, 14, Math.PI, 0);
    path.lineTo(14, 4);
    path.moveTo(-14, -8);
    path.lineTo(-14, 4);
  });
  area(painter, "line", (path) => path.roundRect(-22, 2, 44, 32, 5));
  painter.ring({ x: 0, y: 17 }, 4, "body");
};

/** Rings on a way that bends. */
export const gates: Draw = (painter) => {
  hills(painter);
  line(painter, { dashes: [4, 4] }, (path) => {
    path.moveTo(-60, 14);
    path.quadraticCurveTo(-10, 20, 12, -6);
    path.quadraticCurveTo(28, -24, 58, -26);
  });
  for (const [index, [x, y, high]] of (
    [
      [-14, 12, 17],
      [24, -14, 13],
      [58, -26, 9],
    ] as const
  ).entries()) {
    line(
      painter,
      { shade: index === 0 ? "bright" : "dim", thickness: 2.6 },
      (path) => path.ellipse(x, y, high * 0.62, high, 0.3, 0, 7),
    );
  }
  jet(painter, { x: -54, y: 14, length: 32, degrees: 82, shade: "bright" });
};

/** A tight circle within a wide one. */
export const hardTurn: Draw = (painter) => {
  line(painter, { shade: "line", dashes: [4, 5] }, (path) => {
    path.moveTo(-58, 42);
    path.bezierCurveTo(-58, -56, 62, -56, 62, 42);
  });
  line(painter, { shade: "bright", thickness: 2.4 }, (path) => {
    path.moveTo(-58, 42);
    path.bezierCurveTo(-58, -12, 2, -12, 2, 24);
  });
  jet(painter, { x: 2, y: 26, length: 34, degrees: 178, shade: "bright" });
  painter.text("7 G", 34, 6, {
    size: 17,
    shade: "bright",
    align: "center",
    isMono: true,
  });
};

/** Up, over and down again, seen from the side. */
export const loop: Draw = (painter) => {
  hills(painter);
  line(painter, { shade: "bright", dashes: [5, 4] }, (path) => {
    path.moveTo(-70, 28);
    path.lineTo(0, 28);
    path.arc(0, -4, 32, Math.PI / 2, -Math.PI * 1.45, true);
  });
  jet(painter, { x: 0, y: -36, length: 30, degrees: -90, shade: "bright" });
};

/** The ring ahead of the target, and the rounds that go there. */
export const gunPass: Draw = (painter) => {
  jet(painter, { x: 6, y: -16, length: 34, degrees: 62, shade: "threat" });
  painter.ring({ x: 48, y: -30 }, 11, "bright");
  painter.ring({ x: 48, y: -30 }, 1.5, "bright");
  line(painter, { shade: "bright", dashes: [7, 8], thickness: 2 }, (path) => {
    path.moveTo(-34, 22);
    path.lineTo(40, -25);
  });
  jet(painter, { x: -46, y: 30, length: 38, degrees: 58, shade: "bright" });
};

/** One against one, for a star. */
export const checkride: Draw = (painter) => {
  jet(painter, { x: -44, y: 10, length: 44, degrees: 60, shade: "bright" });
  jet(painter, { x: 44, y: 10, length: 44, degrees: -60, shade: "threat" });
  brackets(painter, { x: 44, y: 10 }, 26, "threat");
  painter.star({ x: 0, y: -24 }, 15, "bright");
};

/** The jet under as many stars as it was flown for. */
const flownFor =
  (stars: number): Draw =>
  (painter) => {
    jet(painter, { x: 0, y: 14, length: 52, degrees: 0, shade: "bright" });
    for (let i = 0; i < 3; i += 1) {
      painter.star(
        { x: (i - 1) * 36, y: i === 1 ? -30 : -20 },
        13,
        i < stars ? "bright" : "line",
      );
    }
  };

export const oneStar = flownFor(1);
export const twoStars = flownFor(2);
export const threeStars = flownFor(3);
