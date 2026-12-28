import type { Painter } from "@/consoles";
import { isOnWheels } from "../sensors";
import { type Flown, readFlown } from "./seat";

const NUMBERS = { size: 26, isMono: true } as const;
const UNITS_A_DEGREE = 9;
const RADIANS_A_DEGREE = Math.PI / 180;
const KMH_A_METER_PER_SECOND = 3.6;
const RUNG_DEGREES = 10;
/** Rungs farther from the nose than this are off the screen. */
const SEEN_DEGREES = 34;
const BANKS = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60] as const;
const TAPE = { y: 38, unitsADegree: 9, reachDegrees: 40 } as const;
const TAPE_BOX = { y: 12, width: 84, height: 46 } as const;

/** Every rung of the pitch ladder in sight, dashed under the horizon. */
const paintLadder = (
  painter: Painter,
  { pitchDegrees, bankDegrees }: Readonly<Flown>,
): void => {
  const { context } = painter;
  const first = Math.ceil((pitchDegrees - SEEN_DEGREES) / RUNG_DEGREES);
  const last = Math.floor((pitchDegrees + SEEN_DEGREES) / RUNG_DEGREES);

  for (let step = first; step <= last; step += 1) {
    const pitch = step * RUNG_DEGREES;

    if (pitch === 0 || Math.abs(pitch) > 90) continue;

    const at = (pitchDegrees - pitch) * UNITS_A_DEGREE;
    const end = pitch > 0 ? 12 : -12;

    context.setLineDash(pitch < 0 ? [16, 9] : []);
    painter.stroke([-130, at + end, -130, at, -46, at], "body", 3);
    painter.stroke([46, at, 130, at, 130, at + end], "body", 3);
    context.setLineDash([]);
    // Past the vertical the numbers would be read upside down
    if (Math.abs(bankDegrees) < 120) {
      painter.text(`${Math.abs(pitch)}`, -144, at, {
        ...NUMBERS,
        align: "right",
      });
    }
  }
};

/** The ground and the ladder, which stay with the world as the jet banks. */
const paintWorld = (
  painter: Painter,
  flown: Readonly<Flown>,
  middle: number,
  center: number,
): void => {
  const { context } = painter;
  const reach = painter.width + painter.height;
  const horizon = flown.pitchDegrees * UNITS_A_DEGREE;

  context.save();
  context.translate(middle, center);
  context.rotate(-flown.bankDegrees * RADIANS_A_DEGREE);
  painter.fillBox(
    { x: -reach, y: horizon, width: reach * 2, height: reach * 2 },
    "faint",
  );
  painter.stroke([-reach, horizon, reach, horizon], "body", 4);
  paintLadder(painter, flown);
  context.restore();
};

/** The bank's scale over the horizon, and where the jet is on it. */
const paintBank = (
  painter: Painter,
  middle: number,
  y: number,
  bankDegrees: number,
): void => {
  const { context } = painter;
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
  context.save();
  context.translate(middle, y);
  context.rotate(-bankDegrees * RADIANS_A_DEGREE);
  painter.stroke(
    [-12, 22 - radius, 0, 3 - radius, 12, 22 - radius, -12, 22 - radius],
    "bright",
    3,
  );
  context.restore();
};

/** The heading's tape, which runs under its box as the jet turns. */
const paintHeading = (
  painter: Painter,
  middle: number,
  headingDegrees: number,
): void => {
  const { y, unitsADegree, reachDegrees } = TAPE;
  const first = Math.ceil((headingDegrees - reachDegrees) / 5) * 5;

  painter.fillBox({ x: 0, y: 0, width: painter.width, height: 74 }, "screen");
  for (let mark = first; mark <= headingDegrees + reachDegrees; mark += 5) {
    const x = middle + (mark - headingDegrees) * unitsADegree;
    const isMain = mark % 10 === 0;

    painter.stroke([x, 74, x, isMain ? 58 : 65], "body", 2.5);
    if (isMain && Math.abs(x - middle) > TAPE_BOX.width) {
      const tens = ((mark + 360) % 360) / 10;

      painter.text(`${tens}`.padStart(2, "0"), x, y, {
        ...NUMBERS,
        align: "center",
      });
    }
  }

  const box = { ...TAPE_BOX, x: middle - TAPE_BOX.width / 2 };

  painter.fillBox(box, "screen");
  painter.outline(box, "bright");
  painter.text(
    `${Math.round(headingDegrees) % 360}`.padStart(3, "0"),
    middle,
    y - 2,
    { ...NUMBERS, size: 34, align: "center", shade: "bright" },
  );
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
 * pilot when the wide screen is gone.
 */
export const paintAttitude = (painter: Painter): void => {
  const { width, height } = painter;
  const middle = width / 2;
  const center = height / 2 + 26;
  const flown = readFlown();
  const speed = Math.round(flown.metersPerSecond * KMH_A_METER_PER_SECOND);

  paintWorld(painter, flown, middle, center);
  paintBank(painter, middle, center, flown.bankDegrees);
  paintHeading(painter, middle, flown.headingDegrees);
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
  paintValue(painter, 78, center, ["KM/H", `${speed}`]);
  paintValue(painter, width - 78, center, [
    "M",
    `${Math.round(flown.altitudeMeters)}`,
  ]);
  if (!isOnWheels()) return;

  painter.text("PARKED", middle, height - 34, {
    ...NUMBERS,
    align: "center",
    shade: "dim",
    tracking: 6,
  });
};
