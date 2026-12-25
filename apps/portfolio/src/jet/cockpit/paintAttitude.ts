import type { Painter } from "@/consoles";

const NUMBERS = { size: 26, isMono: true } as const;
const UNITS_A_DEGREE = 9;
/** Nose up two degrees, as the jet stands on its gear. */
const PITCH_DEGREES = 2;
const HEADING_DEGREES = 0;
const RUNGS = [-10, 10] as const;
const BANKS = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60] as const;
const TAPE = { y: 38, unitsADegree: 9, reachDegrees: 30 } as const;

/** The rungs of the pitch ladder, dashed under the horizon. */
const paintLadder = (painter: Painter, middle: number, y: number): void => {
  const { context } = painter;

  for (const pitch of RUNGS) {
    const at = y - pitch * UNITS_A_DEGREE;
    const end = pitch > 0 ? 12 : -12;

    context.setLineDash(pitch < 0 ? [16, 9] : []);
    painter.stroke(
      [middle - 130, at + end, middle - 130, at, middle - 46, at],
      "body",
      3,
    );
    painter.stroke(
      [middle + 46, at, middle + 130, at, middle + 130, at + end],
      "body",
      3,
    );
    painter.text(`${Math.abs(pitch)}`, middle - 144, at, {
      ...NUMBERS,
      align: "right",
    });
  }
  context.setLineDash([]);
};

/** The bank's scale, over the horizon, and where the jet is on it: level. */
const paintBank = (painter: Painter, middle: number, y: number): void => {
  const radius = 186;

  for (const bank of BANKS) {
    const angle = (bank * Math.PI) / 180;
    const length = bank % 30 === 0 ? 20 : 11;
    const across = Math.sin(angle);
    const up = Math.cos(angle);

    painter.stroke(
      [
        middle + across * radius,
        y - up * radius,
        middle + across * (radius + length),
        y - up * (radius + length),
      ],
      "body",
      3,
    );
  }
  painter.stroke(
    [
      middle - 12,
      y - radius + 22,
      middle,
      y - radius + 3,
      middle + 12,
      y - radius + 22,
      middle - 12,
      y - radius + 22,
    ],
    "bright",
    3,
  );
};

const paintHeading = (painter: Painter, middle: number): void => {
  const { y, unitsADegree, reachDegrees } = TAPE;

  painter.fillBox({ x: 0, y: 0, width: painter.width, height: 74 }, "screen");
  for (let turn = -reachDegrees; turn <= reachDegrees; turn += 5) {
    const x = middle + turn * unitsADegree;
    const isMain = turn % 10 === 0;

    painter.stroke([x, 74, x, isMain ? 58 : 65], "body", 2.5);
    if (isMain && turn !== 0) {
      const heading = (HEADING_DEGREES + turn + 360) % 360;

      painter.text(`${heading / 10}`.padStart(2, "0"), x, y, {
        ...NUMBERS,
        align: "center",
      });
    }
  }
  painter.outline({ x: middle - 42, y: 12, width: 84, height: 46 }, "bright");
  painter.text("000", middle, y - 2, {
    ...NUMBERS,
    size: 34,
    align: "center",
    shade: "bright",
  });
};

/** A value in a box at a side, as the tapes of a real one have it. */
const paintValue = (
  painter: Painter,
  x: number,
  y: number,
  [name, value]: readonly [string, string],
): void => {
  const box = { x: x - 56, y: y - 26, width: 112, height: 52 };

  painter.fillBox(box, "screen");
  painter.outline(box, "body");
  painter.text(value, x, y + 1, {
    ...NUMBERS,
    size: 34,
    align: "center",
    shade: "bright",
  });
  painter.text(name, x, y - 44, { ...NUMBERS, align: "center", shade: "dim" });
};

/**
 * Which way up the jet is, its heading, speed and height: what is left to a
 * pilot when the wide screen is gone. Parked, it is level and still.
 */
export const paintAttitude = (painter: Painter): void => {
  const { width, height } = painter;
  const middle = width / 2;
  const center = height / 2 + 26;
  const horizon = center + PITCH_DEGREES * UNITS_A_DEGREE;

  painter.fillBox(
    { x: 0, y: horizon, width, height: height - horizon },
    "faint",
  );
  painter.stroke([0, horizon, width, horizon], "body", 4);
  paintLadder(painter, middle, horizon);
  paintBank(painter, middle, center);
  paintHeading(painter, middle);
  painter.stroke(
    [middle - 96, center, middle - 38, center, middle - 38, center + 18],
    "bright",
    8,
  );
  painter.stroke(
    [middle + 96, center, middle + 38, center, middle + 38, center + 18],
    "bright",
    8,
  );
  painter.fillBox(
    { x: middle - 5, y: center - 5, width: 10, height: 10 },
    "bright",
  );
  paintValue(painter, 78, center, ["KM/H", "0"]);
  paintValue(painter, width - 78, center, ["M", "0"]);
  painter.text("PARKED", middle, height - 34, {
    ...NUMBERS,
    align: "center",
    shade: "dim",
    tracking: 6,
  });
};
