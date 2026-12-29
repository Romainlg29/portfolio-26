import type { Painter } from "@/consoles";
import { area, jet, line, type Place, traceJet } from "./marks";

type Draw = (painter: Painter) => void;

/** The places of a contest, the first the highest. */
export const ranked: Draw = (painter) => {
  painter.fillBox({ x: -45, y: 16, width: 28, height: 26 }, "line");
  painter.fillBox({ x: 17, y: 24, width: 28, height: 18 }, "line");
  painter.fillBox({ x: -15, y: 2, width: 30, height: 40 }, "body");
  painter.star({ x: 0, y: -22 }, 18, "bright");
};

/** Two wing to wing. */
export const invite: Draw = (painter) => {
  jet(painter, { x: -16, y: -8, length: 56, degrees: 0, shade: "bright" });
  jet(painter, { x: 28, y: 14, length: 44, degrees: 0, shade: "body" });
};

/** The places of a code, the first of them typed. */
export const join: Draw = (painter) => {
  for (const [index, letter] of ["K", "7", "", "", "", ""].entries()) {
    const box = { x: -71 + index * 24, y: -15, width: 20, height: 30 };

    painter.outline(box, letter === "" ? "dim" : "bright");
    painter.text(letter, box.x + 10, 1, {
      size: 18,
      shade: "bright",
      isMono: true,
      align: "center",
    });
  }
};

/** The more stars, the worse for whoever meets it. */
const bot =
  (stars: number): Draw =>
  (painter) => {
    jet(painter, {
      x: 0,
      y: -10,
      length: 56,
      degrees: 0,
      shade: "threat",
      isHollow: stars < 3,
    });
    for (let i = 0; i < 3; i += 1) {
      painter.star(
        { x: (i - 1) * 22, y: 34 },
        8,
        i < stars ? "bright" : "line",
      );
    }
  };

export const rookie = bot(1);
export const veteran = bot(2);
export const ace = bot(3);

/** A jet flown by a small network: three layers, all joined. */
export const ai: Draw = (painter) => {
  jet(painter, {
    x: 0,
    y: -18,
    length: 40,
    degrees: 0,
    shade: "threat",
    isHollow: false,
  });
  const layers = [[18, 30, 42], [24, 36], [30]].map((heights, layer) =>
    heights.map((y) => ({ x: (layer - 1) * 28, y })),
  );

  for (const [layer, nodes] of layers.entries()) {
    for (const from of nodes) {
      for (const to of layers[layer + 1] ?? []) {
        painter.stroke([from.x, from.y, to.x, to.y], "line", 1.2);
      }
    }
    for (const node of nodes) painter.ring(node, 3, "bright");
  }
};

export const headset: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 3 }, (path) => {
    path.moveTo(-34, -8);
    path.quadraticCurveTo(0, -48, 34, -8);
  });
  area(painter, "bright", (path) => path.roundRect(-38, -12, 76, 38, 10));
  area(painter, "screen", (path) => path.roundRect(-30, -5, 26, 22, 6));
  area(painter, "screen", (path) => path.roundRect(4, -5, 26, 22, 6));
};

export const goOn: Draw = (painter) =>
  area(painter, "bright", (path) => {
    path.moveTo(-20, -28);
    path.lineTo(30, 0);
    path.lineTo(-20, 28);
  });

/** Out by the door. */
export const leave: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 3 }, (path) => {
    path.moveTo(2, -28);
    path.lineTo(-30, -28);
    path.lineTo(-30, 28);
    path.lineTo(2, 28);
  });
  line(painter, { shade: "bright", thickness: 3 }, (path) => {
    path.moveTo(-10, 0);
    path.lineTo(34, 0);
    path.moveTo(20, -14);
    path.lineTo(34, 0);
    path.lineTo(20, 14);
  });
};

const SWEEP_SECONDS = 5;

/** A radar that goes round. */
export const search: Draw = (painter) => {
  const turns = (painter.readSeconds() / SWEEP_SECONDS) % 1;
  const angle = turns * Math.PI * 2;

  area(painter, "faint", (path) => path.arc(0, 0, 42, 0, 7));
  area(painter, "line", (path) => {
    path.moveTo(0, 0);
    path.arc(0, 0, 42, angle - 0.8, angle);
  });
  for (const radius of [14, 28, 42]) {
    painter.ring({ x: 0, y: 0 }, radius, "dim");
  }
  painter.stroke(
    [0, 0, Math.cos(angle) * 42, Math.sin(angle) * 42],
    "bright",
    1.6,
  );
  jet(painter, { x: 0, y: 0, length: 16, degrees: 0, shade: "bright" });
};

export const won: Draw = (painter) => {
  jet(painter, { x: 0, y: 6, length: 66, degrees: 0, shade: "bright" });
  for (const x of [-44, 44]) painter.star({ x, y: -14 }, 11, "bright");
};

export const drawn: Draw = (painter) => {
  jet(painter, { x: -30, y: 0, length: 56, degrees: 0, shade: "body" });
  jet(painter, { x: 30, y: 0, length: 56, degrees: 0, shade: "threat" });
};

/** Where the jet that is lost breaks, from over its nose to under its tail. */
const BREAK: readonly (readonly [number, number])[] = [
  [16, -50],
  [12, -16],
  [16, -7],
  [6, 3],
  [14, 13],
  [5, 24],
  [10, 50],
];
const FAR = 90;
const LOST_JET = { x: 0, y: 0, length: 82, degrees: 0 } as const;

type Half = Place & { degrees: number; side: -1 | 1 };

/** All of the jet at one side of the break, with the break itself in red. */
const half = (painter: Painter, { x, y, degrees, side }: Half): void => {
  const { context } = painter;

  context.save();
  context.translate(x, y);
  context.rotate((degrees * Math.PI) / 180);
  context.beginPath();
  context.moveTo(side * FAR, -FAR);
  for (const [across, along] of BREAK) context.lineTo(across, along);
  context.lineTo(side * FAR, FAR);
  context.closePath();
  context.clip();
  jet(painter, { ...LOST_JET, shade: "body", isHollow: true });
  context.beginPath();
  traceJet(context, LOST_JET);
  context.clip();
  line(painter, { shade: "threat", thickness: 5 }, (path) => {
    for (const [across, along] of BREAK) path.lineTo(across, along);
  });
  context.restore();
};

/** Small pieces that fly off between the halves. */
const SHARDS: readonly (readonly number[])[] = [
  [17, -31, 22, -34, 21, -27],
  [27, -21, 33, -20, 28, -15],
];

/** The pilot's own jet, broken in two. */
export const lost: Draw = (painter) => {
  half(painter, { x: -9, y: 0, degrees: -7, side: -1 });
  half(painter, { x: 8, y: 3, degrees: 16, side: 1 });
  for (const points of SHARDS) {
    area(painter, "threat", (path) => {
      for (let i = 0; i < points.length; i += 2) {
        path.lineTo(points[i]!, points[i + 1]!);
      }
    });
  }
};
