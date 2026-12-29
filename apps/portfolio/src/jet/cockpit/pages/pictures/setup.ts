import type { Painter } from "@/consoles";
import { area, arrow, bust, jet, line } from "./marks";

type Draw = (painter: Painter) => void;

/** What somebody says, going off to the right. */
const speech = (painter: Painter): void => {
  for (const radius of [12, 24]) {
    line(painter, { shade: "bright", thickness: 5 }, (path) =>
      path.arc(14, -6, radius, -0.8, 0.8),
    );
  }
};

export const planeVoice: Draw = (painter) => {
  jet(painter, { x: -16, y: 0, length: 60, degrees: 0, shade: "body" });
  speech(painter);
};

export const instructorVoice: Draw = (painter) => {
  bust(painter, -16);
  speech(painter);
};

/** Where the rounds will be, and the line from the gun to there. */
export const gunAid: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 5 }, (path) => {
    path.arc(0, 0, 24, 0, Math.PI * 2);
    for (const [x, y] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      path.moveTo(x * 24, y * 24);
      path.lineTo(x * 34, y * 34);
    }
  });
  area(painter, "bright", (path) => path.arc(0, 0, 6, 0, Math.PI * 2));
};

/** The seat from its side, and which way it goes. */
const seat =
  (angle: number): Draw =>
  (painter) => {
    line(painter, { shade: "body", thickness: 9 }, (path) => {
      path.moveTo(-40, -28);
      path.lineTo(-32, 16);
      path.lineTo(-6, 16);
    });
    line(painter, { shade: "body", thickness: 5 }, (path) => {
      path.moveTo(-36, 30);
      path.lineTo(-4, 30);
    });
    arrow(painter, { x: 24, y: 0, angle });
  };

export const seatCloser = seat(0);
export const seatFarther = seat(Math.PI);
export const seatHigher = seat(-Math.PI / 2);
export const seatLower = seat(Math.PI / 2);

/** What the helmet shows, and one part of it on its way elsewhere. */
export const arrange: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 5 }, (path) => {
    path.roundRect(-46, -34, 92, 68, 10);
    for (const y of [-14, 0, 14]) {
      path.moveTo(-34, y);
      path.lineTo(-18, y);
    }
  });
  arrow(painter, { x: 14, y: 0, angle: 0 });
};
