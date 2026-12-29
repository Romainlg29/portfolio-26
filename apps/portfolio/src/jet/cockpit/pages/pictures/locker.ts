import type { Painter } from "@/consoles";
import { PAINT_COLORS, VISOR_COLORS } from "@/deck/lookColors";
import type { Paint, Visor } from "@/deck/useLook";
import { area, line, traceJet } from "./marks";

type Draw = (painter: Painter) => void;

/** The jet from above, in the two shades of a paint. */
const painted =
  (paint: Paint): Draw =>
  ({ context }) => {
    const { dark, light } = PAINT_COLORS[paint];

    context.save();
    context.beginPath();
    traceJet(context, { x: 0, y: 0, length: 84, degrees: 0 });
    context.fillStyle = dark;
    context.fill();
    context.clip();
    context.fillStyle = light;
    for (const [x, y] of [
      [-40, 14],
      [-6, -40],
      [2, 2],
      [22, 26],
    ] as const) {
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 26, y - 6);
      context.lineTo(x + 14, y + 20);
      context.lineTo(x - 6, y + 12);
      context.fill();
    }
    context.restore();
  };

/** What one sees through a helmet, in the colour that it writes in. */
const written =
  (visor: Visor): Draw =>
  ({ context }) => {
    context.save();
    context.strokeStyle = VISOR_COLORS[visor];
    context.lineWidth = 3;
    context.lineCap = "round";
    context.beginPath();
    context.arc(0, 0, 9, 0, Math.PI * 2);
    for (const side of [-1, 1]) {
      context.moveTo(side * 9, 0);
      context.lineTo(side * 24, 0);
      context.moveTo(side * 44, -26);
      context.lineTo(side * 36, -26);
      context.lineTo(side * 36, 26);
      context.lineTo(side * 44, 26);
      context.moveTo(side * 14, 20);
      context.lineTo(side * 24, 20);
    }
    context.moveTo(0, -9);
    context.lineTo(0, -18);
    context.stroke();
    context.restore();
  };

/** A shield, with a stripe for each rank, and a star over the last two. */
const patch =
  (stripes: number, hasStar = false): Draw =>
  (painter) => {
    line(painter, { shade: "body", thickness: 3 }, (path) => {
      path.moveTo(-30, -36);
      path.lineTo(30, -36);
      path.lineTo(30, 6);
      path.quadraticCurveTo(28, 28, 0, 40);
      path.quadraticCurveTo(-28, 28, -30, 6);
      path.closePath();
    });
    if (hasStar) painter.star({ x: 0, y: -18 }, 12, "bright");
    for (let index = 0; index < stripes; index += 1) {
      const y = (hasStar ? 6 : -4) + index * 10;

      line(painter, { shade: "bright", thickness: 4 }, (path) => {
        path.moveTo(-15, y);
        path.lineTo(0, y - 8);
        path.lineTo(15, y);
      });
    }
  };

/** A locker of the squadron, its door shut. */
export const locker: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 3 }, (path) => {
    path.roundRect(-24, -38, 48, 76, 4);
  });
  for (const y of [-28, -21, -14]) {
    line(painter, { thickness: 3 }, (path) => {
      path.moveTo(-12, y);
      path.lineTo(12, y);
    });
  }
  area(painter, "bright", (path) => path.rect(12, 0, 4, 14));
};

export const paintGrey = painted("grey");
export const paintOcean = painted("ocean");
export const paintDesert = painted("desert");
export const paintAggressor = painted("aggressor");
export const paintGold = painted("gold");
export const visorGreen = written("green");
export const visorAmber = written("amber");
export const visorAqua = written("aqua");
export const visorViolet = written("violet");
export const visorRose = written("rose");
export const patchCadet = patch(1);
export const patchWingman = patch(2);
export const patchFlightLead = patch(3);
export const patchAce = patch(2, true);
export const patchLegend = patch(3, true);
