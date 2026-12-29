import { scanView } from "@/account/scan/scanView";
import type { Painter } from "@/consoles";
import { line } from "./marks";

type Draw = (painter: Painter) => void;

const corners = (painter: Painter, across: number, down: number): void =>
  line(painter, { shade: "bright", thickness: 5 }, (path) => {
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      path.moveTo(x * across, y * (down - 14));
      path.lineTo(x * across, y * down);
      path.lineTo(x * (across - 14), y * down);
    }
  });

/** The three large squares of a QR code, and some of the small ones. */
export const scan: Draw = (painter) => {
  corners(painter, 34, 34);
  for (const [x, y] of [
    [-21, -21],
    [5, -21],
    [-21, 5],
  ] as const) {
    painter.fillBox({ x, y, width: 16, height: 16 }, "body");
    painter.fillBox({ x: x + 5, y: y + 5, width: 6, height: 6 }, "screen");
  }
  for (const [x, y] of [
    [5, 5],
    [15, 5],
    [10, 10],
    [5, 15],
    [15, 15],
  ] as const) {
    painter.fillBox({ x, y, width: 5, height: 5 }, "body");
  }
};

/** What the headset's camera sees, for the wearer to find their phone by. */
export const camera: Draw = (painter) => {
  const view = scanView();

  if (view && view.videoWidth > 0) {
    // So that it is drawn again
    painter.readSeconds();

    const height = 90;
    const width = Math.min((height * view.videoWidth) / view.videoHeight, 160);

    painter.context.drawImage(view, -width / 2, -height / 2, width, height);
  }
  corners(painter, 32, 32);
};
