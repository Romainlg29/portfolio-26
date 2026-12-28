import { MathUtils, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { Scope, Spot } from "./Scope";

const KNOTS = 1.943_84;
const FEET = 3.280_84;
/** Two minutes of dry thrust and little more: time to end it. */
const LOW_FUEL_KILOGRAMS = 500;
/** The air of `crates/combat/src/air.rs`. */
const TROPOPAUSE_METERS = 11_000;

const LADDER_DEGREES = [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60] as const;
const RUNG_RADIANS = 0.075;
const HORIZON_RADIANS = 0.32;
const GAP = 0.35;
const CLEAR_TOP_PIXELS = 84;

const UP = new Vector3(0, 1, 0);
const nose = new Vector3();
const heading = new Vector3();
const aside = new Vector3();
const rung = new Vector3();
const left: Spot = { x: 0, y: 0, isAhead: false };
const right: Spot = { x: 0, y: 0, isAhead: false };
const spot: Spot = { x: 0, y: 0, isAhead: false };

const speedOfSound = (meters: number): number =>
  Math.sqrt(
    1.4 * 287.05 * (288.15 - 0.0065 * Math.min(meters, TROPOPAUSE_METERS)),
  );

/** One line of the ladder: a height over the horizon, across the nose. */
const paintRung = (scope: Scope, degrees: number, halfRadians: number) => {
  const radians = MathUtils.degToRad(degrees);

  rung
    .copy(heading)
    .multiplyScalar(Math.cos(radians))
    .addScaledVector(UP, Math.sin(radians));
  scope.spotOf(direction.copy(rung).addScaledVector(aside, -halfRadians), left);
  scope.spotOf(direction.copy(rung).addScaledVector(aside, halfRadians), right);
  if (!left.isAhead || !right.isAhead) return;
  // The clock and the heading are up there
  if (Math.min(left.y, right.y) < CLEAR_TOP_PIXELS * scope.scale) return;

  const gapX = (right.x - left.x) * GAP;
  const gapY = (right.y - left.y) * GAP;
  const ink = degrees === 0 ? "green" : "dim";

  if (degrees < 0) scope.context.setLineDash([6, 5]);
  scope.line([left.x, left.y, left.x + gapX, left.y + gapY], ink);
  scope.line([right.x - gapX, right.y - gapY, right.x, right.y], ink);
  scope.context.setLineDash([]);
  if (degrees !== 0) {
    scope.text(
      String(Math.abs(degrees)),
      { x: right.x + (right.x - left.x) * 0.1, y: right.y },
      { size: 11, ink: "dim", align: "center" },
    );
  }
};

const direction = new Vector3();

/** The horizon and the ladder over and under it, where they really are. */
const paintLadder = (scope: Scope): void => {
  heading.set(nose.x, 0, nose.z);
  // Straight up or down there is no heading
  if (heading.lengthSq() < 0.02) return;

  heading.normalize();
  aside.crossVectors(heading, UP);
  paintRung(scope, 0, HORIZON_RADIANS);
  for (const degrees of LADDER_DEGREES) {
    paintRung(scope, degrees, RUNG_RADIANS);
  }
};

/** Where the jet goes, which is not where its nose points. */
const paintPath = (scope: Scope, velocity: Vector3): void => {
  const { x, y, isAhead } = scope.spotOf(velocity, spot);
  const size = 7 * scope.scale;

  if (!isAhead) return;

  scope.ring({ x, y }, 7);
  scope.line([x - size * 2.4, y, x - size, y]);
  scope.line([x + size, y, x + size * 2.4, y]);
  scope.line([x, y - size, x, y - size * 1.9]);
};

const paintNose = (scope: Scope): void => {
  const { x, y, isAhead } = scope.spotOf(nose, spot);
  const size = 9 * scope.scale;

  if (!isAhead) return;

  scope.line([x - size, y, x - size * 0.35, y]);
  scope.line([x + size * 0.35, y, x + size, y]);
  scope.line([x, y - size, x, y - size * 0.35]);
  scope.line([x, y + size * 0.35, x, y + size]);
};

const headingDegrees = (): string => {
  const degrees = MathUtils.radToDeg(Math.atan2(nose.x, -nose.z));

  return String(Math.round((degrees + 360) % 360) % 360).padStart(3, "0");
};

/** How far from the middle the two columns of numbers stand. */
export const columnOffset = ({ width, height, scale }: Scope): number =>
  Math.min(
    width * 0.36,
    290 * scale,
    // Inside the canopy's frame, which is as wide as the picture is high
    height * 0.365 - 37 * scale,
  );

/** The lever, the fuel, and whether the angle limiter is off. */
const paintEngines = (
  scope: Scope,
  { own, input }: Combat,
  x: number,
): void => {
  const { throttle, airbrake, isLimiterOff } = input.controls;
  const power = throttle > 1 ? "AB" : `${Math.round(throttle * 100)}%`;

  scope.text(airbrake > 0 ? "BRAKE" : `THR ${power}`, {
    x,
    y: scope.rowY(4),
  });
  scope.text(
    `FUEL ${Math.round(own.fuelKilograms / 10) * 10}`,
    { x, y: scope.rowY(5) },
    { ink: own.fuelKilograms < LOW_FUEL_KILOGRAMS ? "threat" : "green" },
  );
  if (isLimiterOff) {
    scope.text("LIMITER OFF", { x, y: scope.rowY(6) }, { ink: "threat" });
  }
};

const paintNumbers = (scope: Scope, combat: Combat): void => {
  const { own } = combat;
  const { middleX, boxY, scale } = scope;
  const offset = columnOffset(scope);
  const x = middleX - offset;
  const speed = own.velocity.length();
  const box = { width: 74 * scale, height: 26 * scale };

  for (const [value, edge] of [
    [Math.round(speed * KNOTS), x - box.width / 2],
    [
      Math.round((own.position.y * FEET) / 10) * 10,
      middleX + offset - box.width / 2,
    ],
  ] as const) {
    scope.box(edge, boxY - box.height / 2, box.width, box.height);
    scope.text(
      value.toLocaleString("en"),
      { x: edge + box.width - 8 * scale, y: boxY + 1 },
      { size: 16, align: "right" },
    );
  }

  const column = x - box.width / 2;

  scope.text("KT", { x: column + box.width + 5 * scale, y: boxY + 1 }, SMALL);
  scope.text(
    "FT",
    {
      x: middleX + offset - box.width / 2 - 5 * scale,
      y: boxY + 1,
    },
    SMALL_RIGHT,
  );
  scope.text(`M ${(speed / speedOfSound(own.position.y)).toFixed(2)}`, {
    x: column,
    y: scope.rowY(1),
  });
  scope.text(`G ${own.loadFactor.toFixed(1)}`, {
    x: column,
    y: scope.rowY(2),
  });
  scope.text(`α ${MathUtils.radToDeg(own.angleOfAttackRadians).toFixed(0)}°`, {
    x: column,
    y: scope.rowY(3),
  });
  paintEngines(scope, combat, column);
  scope.text(
    headingDegrees(),
    { x: middleX, y: 46 * scale },
    { size: 15, align: "center" },
  );
};

const SMALL = { size: 11, ink: "dim" } as const;
const SMALL_RIGHT = { ...SMALL, align: "right" } as const;

/** What every flight needs: attitude, speed, height, and the engines. */
export const paintFlight = (scope: Scope, combat: Combat): void => {
  nose.set(0, 0, -1).applyQuaternion(combat.own.attitude);
  paintLadder(scope);
  paintPath(scope, combat.own.velocity);
  paintNose(scope);
  paintNumbers(scope, combat);
};
