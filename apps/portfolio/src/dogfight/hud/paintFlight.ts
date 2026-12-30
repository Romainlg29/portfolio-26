import { MathUtils, type Quaternion, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import { findCourse, type GoingJet, toldSpeedOf } from "./groundRoll";
import { columnEdge, tapeY } from "./layout";
import { paintLadder } from "./paintLadder";
import type { Scope, Segment, Spot } from "./Scope";

const KNOTS = 1.943_84;
const FEET = 3.280_84;
/** The air of `crates/combat/src/air.rs`. */
const TROPOPAUSE_METERS = 11_000;

const TAPE_REACH_DEGREES = 30;
const TAPE_PIXELS_A_DEGREE = 5;

/** How far ahead of now the trend of the speed and the height tells. */
const TREND_SECONDS = 6;
const MOST_TREND_PIXELS = 46;
const KNOTS_A_PIXEL = 1.6;
const FEET_A_PIXEL = 90;

const nose = new Vector3();
const wing = new Vector3();
const roof = new Vector3();
const course = new Vector3();
const spot: Spot = { x: 0, y: 0, isAhead: false };

/** What of the flight is not read from the jet as it is now. */
export type FlightLook = {
  /** Metres a second, each second */
  acceleration: number;
  /** Whether the pilot looks away from where the nose points */
  isAside: boolean;
};

/** Of the compass: closer together on a narrow picture. */
const pixelsADegree = ({ scale, width }: Scope): number =>
  Math.min(TAPE_PIXELS_A_DEGREE * scale, (width * 0.24) / TAPE_REACH_DEGREES);

export const speedOfSound = (meters: number): number =>
  Math.sqrt(
    1.4 * 287.05 * (288.15 - 0.0065 * Math.min(meters, TROPOPAUSE_METERS)),
  );

/** Where the jet goes, which is not where its nose points. */
const paintPath = (scope: Scope, velocity: Vector3): void => {
  const { x, y } = scope.spotOf(velocity, spot);
  const size = 6.5 * scope.scale;

  if (!scope.isOnPicture(spot)) return;

  scope.ring({ x, y }, 6.5, "green", { thickness: 2 });
  scope.strokes(
    [
      [x - size * 2.8, y, x - size, y],
      [x + size, y, x + size * 2.8, y],
      [x, y - size * 2, x, y - size],
    ],
    "green",
    2,
  );
};

/** Where the nose points: the waterline, a flat W. */
const paintNose = (scope: Scope): void => {
  const { x, y } = scope.spotOf(nose, spot);
  const size = 6 * scope.scale;

  if (!scope.isOnPicture(spot)) return;

  scope.line([
    x - size * 3.6,
    y,
    x - size * 1.8,
    y,
    x - size * 0.9,
    y + size,
    x,
    y,
    x + size * 0.9,
    y + size,
    x + size * 1.8,
    y,
    x + size * 3.6,
    y,
  ]);
};

const degreesOf = ({ x, z }: Vector3): number =>
  (MathUtils.radToDeg(Math.atan2(x, -z)) + 360) % 360;

const headingText = (degrees: number): string =>
  String(Math.round(degrees) % 360).padStart(3, "0");

/** The way between two headings, the short way round. */
const turnBetween = (from: number, to: number): number =>
  ((to - from + 540) % 360) - 180;

/** Under the compass: a tick where the jet goes, a diamond for the target. */
const paintTapeMarks = (
  scope: Scope,
  now: number,
  velocity: Vector3,
  target: Vector3 | null,
): void => {
  const { middleX, scale } = scope;
  const y = tapeY(scope);
  const pixels = pixelsADegree(scope);
  const markAt = (towards: Vector3): number =>
    middleX +
    MathUtils.clamp(
      turnBetween(now, degreesOf(towards)),
      -TAPE_REACH_DEGREES,
      TAPE_REACH_DEGREES,
    ) *
      pixels;
  const track = markAt(velocity);

  scope.strokes([[track, y + 1 * scale, track, y + 6 * scale]], "green", 2);
  if (target) {
    const x = markAt(target);
    const size = 4.5 * scale;
    const low = y + 15 * scale;

    scope.line([
      x,
      low - size,
      x + size,
      low,
      x,
      low + size,
      x - size,
      low,
      x,
      low - size,
    ]);
  }
};

/** The compass, that rolls by behind the heading, and where the target is. */
const paintTape = (
  scope: Scope,
  velocity: Vector3,
  target: Vector3 | null,
): void => {
  const { middleX, scale } = scope;
  const y = tapeY(scope);
  const now = degreesOf(nose);
  const pixels = pixelsADegree(scope);
  const ticks: Segment[] = [];
  const first = Math.ceil((now - TAPE_REACH_DEGREES) / 5);

  // A phone has the heading and the marks, and no tape behind them
  const last = scope.isCompact ? -Infinity : now + TAPE_REACH_DEGREES;

  for (let step = first; step * 5 <= last; step += 1) {
    const x = middleX + (step * 5 - now) * pixels;

    ticks.push([x, y, x, y - (step % 2 === 0 ? 8 : 4) * scale]);
    // The heading's own box covers what is near it
    if (step % 2 === 0 && Math.abs(x - middleX) > 32 * scale) {
      scope.text(
        String((((step / 2) % 36) + 36) % 36).padStart(2, "0"),
        { x, y: y - 17 * scale },
        { size: 11, ink: "dim", align: "center" },
      );
    }
  }
  scope.strokes(ticks, "dim", 1.2);

  scope.text(
    headingText(now),
    { x: middleX, y: y - 20 * scale },
    { size: 17, align: "center" },
  );
  scope.line([
    middleX - 5 * scale,
    y + 9 * scale,
    middleX,
    y + 2 * scale,
    middleX + 5 * scale,
    y + 9 * scale,
  ]);

  paintTapeMarks(scope, now, velocity, target);
};

/** Less is not worth a place. */
const LEAST_WIND = 1;

/** Beside the compass: where the wind goes, nose up, and its knots. */
const paintWind = (scope: Scope, wind: Vector3): void => {
  if (wind.length() < LEAST_WIND) return;

  const { middleX, scale } = scope;
  const aside = scope.isCompact
    ? 44 * scale
    : TAPE_REACH_DEGREES * pixelsADegree(scope) + 26 * scale;
  const x = middleX - aside;
  const y = tapeY(scope) - 20 * scale;
  const angle = MathUtils.degToRad(
    turnBetween(degreesOf(nose), degreesOf(wind)),
  );
  const [sine, cosine] = [Math.sin(angle), Math.cos(angle)];
  /** A point of the arrow, ahead of its middle and to its right. */
  const at = (ahead: number, right: number): [number, number] => [
    x + (sine * ahead + cosine * right) * scale,
    y + (sine * right - cosine * ahead) * scale,
  ];

  scope.strokes(
    [
      [...at(-7, 0), ...at(7, 0)],
      [...at(7, 0), ...at(2, -4)],
      [...at(7, 0), ...at(2, 4)],
    ],
    "green",
    1.5,
  );
  scope.text(
    String(Math.round(wind.length() * KNOTS)),
    { x, y: y + 17 * scale },
    { size: 11, ink: "dim", align: "center" },
  );
};

/** A number in its window, open to the middle, and where it will be soon. */
const paintWindow = (
  scope: Scope,
  {
    value,
    unit,
    side,
    trend,
  }: {
    value: number;
    unit: string;
    /** -1 for the left column, 1 for the right one */
    side: -1 | 1;
    /** Pixels up */
    trend: number;
  },
): void => {
  const { middleX, boxY, scale } = scope;
  const outer = middleX + side * columnEdge(scope);
  const inner = outer - side * 70 * scale;

  scope.text(
    value.toLocaleString("en"),
    { x: side < 0 ? inner - 4 * scale : outer, y: boxY + 1 },
    { size: 19, align: "right" },
  );
  scope.text(
    unit,
    // Upright the rows are over the number, so its unit goes under it
    {
      x: side < 0 ? inner - 4 * scale : outer,
      y: boxY + (scope.isOverThumbs ? 20 : -20) * scale,
    },
    { size: 10, ink: "dim", align: "right" },
  );

  const reach =
    MathUtils.clamp(trend, -MOST_TREND_PIXELS, MOST_TREND_PIXELS) * scale;

  if (scope.isCompact || Math.abs(reach) < 3 * scale) return;

  // Where it will be soon: a bar that grows up or down, with no head
  const x = outer + side * 8 * scale;

  scope.line([x, boxY, x, boxY - reach], "green", 2);
};

const powerOf = ({
  throttle,
  airbrake,
}: Combat["input"]["controls"]): string => {
  if (airbrake > 0) return "BRAKE";

  return throttle > 1 ? "THR AB" : `THR ${Math.round(throttle * 100)}`;
};

/**
 * Says that the wings may be taken past their stall. The seat's screens say it
 * too: this is for a pilot who does not have them before their eyes.
 */
const limiterRows = (
  scope: Scope,
  { controls }: FlownJet["input"],
  isAside: boolean,
): readonly string[] =>
  controls.isLimiterOff && (isAside || !scope.seesScreens) ? ["LIM OFF"] : [];

/** From here on a pilot is told what is left of them. */
const RESTED_STAMINA = 0.95;

/** Last in its column, for no other row to move as it comes and goes. */
export const staminaRows = ({
  stamina,
}: Pick<Combat["own"], "stamina">): readonly string[] =>
  stamina < RESTED_STAMINA
    ? [`STAMINA ${Math.round(Math.max(stamina, 0) * 100)}%`]
    : [];

/** What of a fight the numbers are read from. */
export type FlownJet = GoingJet & {
  own: Pick<
    Combat["own"],
    | "position"
    | "velocity"
    | "attitude"
    | "loadFactor"
    | "angleOfAttackRadians"
    | "stamina"
  >;
  input: Pick<Combat["input"], "controls">;
};

const paintAltitude = (scope: Scope, { own }: FlownJet): void =>
  paintWindow(scope, {
    value: Math.round((own.position.y * FEET) / 10) * 10,
    unit: "FT",
    side: 1,
    trend: (own.velocity.y * FEET * TREND_SECONDS) / FEET_A_PIXEL,
  });

const paintSpeed = (
  scope: Scope,
  flown: FlownJet,
  { acceleration, isAside }: FlightLook,
): void => {
  const { own, input } = flown;
  const speed = toldSpeedOf(flown);

  paintWindow(scope, {
    value: Math.round(speed * KNOTS),
    unit: "KT",
    side: -1,
    trend: (acceleration * KNOTS * TREND_SECONDS) / KNOTS_A_PIXEL,
  });

  const x = scope.middleX - columnEdge(scope);
  const load = `G ${own.loadFactor.toFixed(1)}`;
  // A phone has its lever under the thumb, and the rest on the screens
  const rows = [
    ...(scope.isCompact ? [] : [load]),
    ...limiterRows(scope, input, isAside),
    ...(isAside || scope.isCompact
      ? []
      : [
          `M ${(speed / speedOfSound(own.position.y)).toFixed(2)}`,
          `α ${MathUtils.radToDeg(own.angleOfAttackRadians).toFixed(0)}°`,
          powerOf(input.controls),
        ]),
    ...staminaRows(own),
  ];

  for (const [index, row] of rows.entries()) {
    scope.text(row, { x, y: scope.rowY(index + 1) }, { size: 13 });
  }
};

/**
 * The jet's own attitude in small, for a pilot who looks away from the nose:
 * the horizon outside is then another one than the jet's.
 */
const paintAttitude = (scope: Scope, attitude: Quaternion): void => {
  const { context, middleX, height, middleY, scale } = scope;
  const radius = 30;
  const low = scope.isOverThumbs ? middleY - 170 * scale : height * 0.74;
  const floor = scope.floorUnder(middleX - 40, middleX + 40);
  const y = Math.max(Math.min(low, floor - 58 * scale), radius * 4);
  const reach = radius * scale;
  const pitch = Math.asin(MathUtils.clamp(nose.y, -1, 1));

  wing.set(1, 0, 0).applyQuaternion(attitude);
  roof.set(0, 1, 0).applyQuaternion(attitude);

  const roll = Math.atan2(wing.y, roof.y);
  const drop = MathUtils.clamp(pitch / (Math.PI / 3), -0.9, 0.9) * reach;

  context.save();
  context.translate(middleX, y);
  context.rotate(roll);
  // What of the ball is under the horizon
  const half = Math.sqrt(reach * reach - drop * drop);
  const angle = Math.asin(drop / reach);

  context.beginPath();
  context.arc(0, 0, reach, angle, Math.PI - angle);
  context.closePath();
  context.fillStyle = "rgba(157, 255, 176, 0.22)";
  context.fill();
  scope.line([-half, drop, half, drop]);
  context.restore();

  scope.ring({ x: middleX, y }, radius, "dim");
  scope.strokes(
    [
      [middleX - 15 * scale, y, middleX - 5 * scale, y],
      [middleX + 5 * scale, y, middleX + 15 * scale, y],
      [middleX, y - 5 * scale, middleX, y - 1 * scale],
    ],
    "green",
    2,
  );
  scope.text(
    headingText(degreesOf(nose)),
    { x: middleX, y: y + 44 * scale },
    { size: 14, align: "center" },
  );
};

/** The columns beside the middle: how fast, and how high. */
export const paintNumbers = (
  scope: Scope,
  flown: FlownJet,
  look: FlightLook,
): void => {
  scope.placed("speed", () => paintSpeed(scope, flown, look));
  scope.placed("altitude", () => paintAltitude(scope, flown));
};

/** Which way the nose points, the jet goes, and the wind. */
export const paintHeading = (
  scope: Scope,
  flown: FlownJet,
  target: Vector3 | null,
): void => {
  nose.set(0, 0, -1).applyQuaternion(flown.own.attitude);
  findCourse(flown, nose, course);
  scope.placed("heading", () => {
    paintTape(scope, course, target);
    paintWind(scope, flown.shown.own.wind);
  });
};

/**
 * What every flight needs: attitude, speed, height, and the engines. Aside of
 * the nose it is less, and the attitude is one of its own.
 * @param target From the jet to the one that is marked, if any is
 */
export const paintFlight = (
  scope: Scope,
  combat: FlownJet,
  look: FlightLook,
  target: Vector3 | null,
): void => {
  const { attitude } = combat.own;

  nose.set(0, 0, -1).applyQuaternion(attitude);
  findCourse(combat, nose, course);
  if (look.isAside) {
    paintAttitude(scope, attitude);
  } else {
    paintLadder(scope, { nose, velocity: course });
    paintNose(scope);
    paintHeading(scope, combat, target);
  }
  paintPath(scope, course);
  paintNumbers(scope, combat, look);
};
