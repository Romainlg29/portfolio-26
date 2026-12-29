import type { Painter } from "@/consoles";
import { area, arrow, brackets, jet, line } from "./marks";

type Draw = (painter: Painter) => void;

const speaker = (painter: Painter, isOn: boolean): void =>
  area(painter, isOn ? "bright" : "dim", (path) => {
    path.moveTo(-40, -12);
    path.lineTo(-24, -12);
    path.lineTo(-4, -30);
    path.lineTo(-4, 30);
    path.lineTo(-24, 12);
    path.lineTo(-40, 12);
  });

export const soundOn: Draw = (painter) => {
  speaker(painter, true);
  for (const radius of [14, 26, 38]) {
    line(painter, { shade: "body", thickness: 4 }, (path) =>
      path.arc(-2, 0, radius, -0.8, 0.8),
    );
  }
};

export const soundOff: Draw = (painter) => {
  speaker(painter, false);
  line(painter, { shade: "body", thickness: 4 }, (path) => {
    path.moveTo(12, -14);
    path.lineTo(40, 14);
    path.moveTo(40, -14);
    path.lineTo(12, 14);
  });
};

/** All of a screen, its corners pulled out. */
export const fullscreen: Draw = (painter) => {
  painter.fillBox({ x: -18, y: -12, width: 36, height: 24 }, "body");
  line(painter, { shade: "bright", thickness: 5 }, (path) => {
    for (const [across, down] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      path.moveTo(across * 36, down * 13);
      path.lineTo(across * 36, down * 28);
      path.lineTo(across * 20, down * 28);
    }
  });
};

/** The name on a pilot's chest. */
export const callsign: Draw = (painter) => {
  area(painter, "line", (path) => path.roundRect(-52, -28, 104, 56, 8));
  jet(painter, { x: -28, y: 0, length: 38, degrees: 0, shade: "bright" });
  painter.fillBox({ x: -4, y: -10, width: 44, height: 6 }, "bright");
  painter.fillBox({ x: -4, y: 5, width: 28, height: 5 }, "dim");
};

const bell =
  (isOn: boolean): Draw =>
  (painter) => {
    const shade = isOn ? "bright" : "dim";

    area(painter, shade, (path) => {
      path.moveTo(-28, 20);
      path.quadraticCurveTo(-18, 10, -18, -8);
      path.quadraticCurveTo(-16, -30, 0, -32);
      path.quadraticCurveTo(16, -30, 18, -8);
      path.quadraticCurveTo(18, 10, 28, 20);
    });
    area(painter, shade, (path) => path.arc(0, 26, 8, 0, Math.PI));
    if (isOn) {
      for (const middle of [0, Math.PI]) {
        line(painter, { shade: "body", thickness: 4 }, (path) =>
          path.arc(0, -8, 40, middle - 0.5, middle + 0.5),
        );
      }
    } else {
      line(painter, { shade: "body", thickness: 4 }, (path) => {
        path.moveTo(-32, 34);
        path.lineTo(32, -34);
      });
    }
  };

export const bellOn = bell(true);
export const bellOff = bell(false);

export const clock: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 4 }, (path) =>
    path.arc(0, 0, 34, 0, Math.PI * 2),
  );
  line(painter, { shade: "bright", thickness: 4 }, (path) => {
    path.moveTo(0, -20);
    path.lineTo(0, 0);
    path.lineTo(14, 10);
  });
};

const mouse = (painter: Painter, x: number): void => {
  area(painter, "body", (path) => path.roundRect(x - 17, -28, 34, 56, 17));
  painter.fillBox({ x: x - 2, y: -20, width: 4, height: 14 }, "screen");
};

/** The faster, the more it leaves behind it. */
const mouseThatLeaves =
  (trails: number): Draw =>
  (painter) => {
    mouse(painter, 26);
    for (let i = 0; i < trails; i += 1) {
      const y = (i - (trails - 1) / 2) * 16;

      line(painter, { shade: "bright", thickness: 4 }, (path) => {
        path.moveTo(-4, y);
        path.lineTo(-4 - (trails > 1 ? 44 : 18), y);
      });
    }
  };

export const slower = mouseThatLeaves(1);
export const faster = mouseThatLeaves(3);

const DOWN = Math.PI / 2;

const eye = (painter: Painter, x: number): void => {
  area(painter, "body", (path) => {
    path.moveTo(x - 26, 0);
    path.quadraticCurveTo(x, -38, x + 26, 0);
    path.quadraticCurveTo(x, 38, x - 26, 0);
  });
  area(painter, "screen", (path) => path.arc(x, 0, 10, 0, Math.PI * 2));
};

/** Which way one looks when the mouse or a finger goes up, or to the right. */
const look =
  (angle: number): Draw =>
  (painter) => {
    eye(painter, -26);
    arrow(painter, { x: 28, y: 0, angle });
  };

export const lookUpNormal = look(-DOWN);
export const lookUpInverted = look(DOWN);
export const lookAsideNormal = look(0);
export const lookAsideInverted = look(Math.PI);

/** Straight ahead again. */
export const center: Draw = (painter) => {
  brackets(painter, { x: 0, y: 0 }, 36);
  painter.ring({ x: 0, y: 0 }, 14, "body");
  area(painter, "bright", (path) => path.arc(0, 0, 5, 0, Math.PI * 2));
};
