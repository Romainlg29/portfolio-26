import type { Painter } from "@/consoles";
import type { Shade } from "@/consoles/theme";
import { area, hills, jet, line } from "./marks";

type Draw = (painter: Painter) => void;

const RAYS = 10;
const FULL_TURN = Math.PI * 2;

const flyThrough = (painter: Painter): void =>
  jet(painter, { x: -30, y: 2, length: 38, degrees: 62, shade: "bright" });

const paintMoon = (painter: Painter): void =>
  // Between two circles, the smaller of them moved aside
  area(painter, "body", (path) => {
    path.arc(42, -24, 15, 0.6, 4.1);
    path.arc(49, -29, 13.5, 3.7, 1.05, true);
  });

const STARS = [
  [-62, -34, 2.4],
  [-34, -26, 1.6],
  [-8, -38, 2.2],
  [14, -18, 1.6],
  [68, -4, 2],
  [-68, -6, 1.6],
] as const;

/** A heap of cloud over all of the picture's width. */
const paintDeck = (painter: Painter, shade: Shade): void =>
  area(painter, shade, (path) => {
    path.moveTo(-80, -45);
    path.lineTo(80, -45);
    path.lineTo(80, -24);
    path.bezierCurveTo(72, -8, 50, -10, 44, -20);
    path.bezierCurveTo(36, -4, 8, -4, 2, -18);
    path.bezierCurveTo(-8, -6, -34, -6, -40, -20);
    path.bezierCurveTo(-50, -10, -74, -10, -80, -24);
  });

const paintRain = (painter: Painter): void =>
  line(painter, { shade: "dim", thickness: 1.2 }, (path) => {
    for (let drop = 0; drop < 12; drop += 1) {
      const x = -74 + drop * 13;
      const y = drop % 2 === 0 ? -2 : 8;

      path.moveTo(x, y);
      path.lineTo(x - 5, y + 11);
    }
  });

const paintBolt = (painter: Painter): void =>
  area(painter, "bright", (path) => {
    path.moveTo(42, -16);
    path.lineTo(28, 8);
    path.lineTo(37, 7);
    path.lineTo(29, 30);
    path.lineTo(51, 0);
    path.lineTo(41, 1);
    path.lineTo(51, -16);
  });

/** The sun over the hills. */
export const day: Draw = (painter) => {
  hills(painter);
  area(painter, "body", (path) => path.arc(42, -20, 11, 0, FULL_TURN));
  line(painter, { shade: "body" }, (path) => {
    for (let ray = 0; ray < RAYS; ray += 1) {
      const angle = (ray / RAYS) * FULL_TURN;
      const [across, down] = [Math.cos(angle), Math.sin(angle)];

      path.moveTo(42 + across * 15, -20 + down * 15);
      path.lineTo(42 + across * 21, -20 + down * 21);
    }
  });
  flyThrough(painter);
};

/** The moon, and stars. */
export const night: Draw = (painter) => {
  hills(painter);
  paintMoon(painter);
  for (const [x, y, size] of STARS) painter.star({ x, y }, size, "dim");
  flyThrough(painter);
};

/** Rain and lightning, out of clouds that let nothing through. */
export const storm: Draw = (painter) => {
  hills(painter);
  paintRain(painter);
  paintDeck(painter, "dim");
  paintBolt(painter);
  flyThrough(painter);
};

/** The same, and what is left of the light is the lightning's. */
export const nightStorm: Draw = (painter) => {
  hills(painter);
  paintRain(painter);
  paintDeck(painter, "line");
  for (const [x, y, size] of STARS) {
    if (y < -20) painter.star({ x, y }, size, "dim");
  }
  paintBolt(painter);
  flyThrough(painter);
};
