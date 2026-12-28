import { MathUtils } from "three";
import { passedAt, TEST_SECONDS, TESTS } from "../boot/selfTest";
import type { Scope } from "./Scope";

/** Of the ring that the test is written in. */
const RADIUS = 84;
const DRAWN_SECONDS = 1;
const TICK_PIXELS = 9;
const ROW = 20;
/** Before each is passed it is there for so long. */
const TRIED_SECONDS = 0.55;
/** Then the ring gives way to the horizon. */
const CLOSES_AT_SECONDS = 3.45;
const HORIZON_SHARE = 0.34;

const { sin, cos, PI } = Math;

/** Four marks round the ring, which turn into their place as it is drawn. */
const paintTicks = (
  scope: Scope,
  { y, radius, turn }: { y: number; radius: number; turn: number },
): void => {
  const { middleX, scale } = scope;

  scope.strokes(
    [0, 1, 2, 3].map((quarter) => {
      const angle = (quarter * PI) / 2 + turn;
      const from = radius * scale;
      const to = (radius + TICK_PIXELS) * scale;

      return [
        middleX + cos(angle) * from,
        y + sin(angle) * from,
        middleX + cos(angle) * to,
        y + sin(angle) * to,
      ] as const;
    }),
  );
};

const paintTests = (scope: Scope, y: number, seconds: number): void => {
  const { middleX, scale } = scope;
  const passed = passedAt(seconds);

  for (const [index, { name, passedAt: at }] of TESTS.entries()) {
    if (seconds < at - TRIED_SECONDS) continue;

    const row = y + (index - (TESTS.length - 1) / 2) * ROW * scale;

    scope.text(
      name,
      { x: middleX - 58 * scale, y: row },
      { size: 12, ink: index < passed ? "green" : "dim" },
    );
    if (index < passed) {
      scope.text(
        "OK",
        { x: middleX + 58 * scale, y: row },
        { size: 12, align: "right" },
      );
    }
  }
};

/**
 * What a helmet writes on a visor that nothing is seen through yet.
 * @param seconds How far into its test it is
 */
export const paintBoot = (
  scope: Scope,
  seconds: number,
  isCalm: boolean,
): void => {
  const { middleX, middleY, scale, width } = scope;
  // Over the cockpit's screens, which glow under it
  const floor = scope.floorUnder(middleX - 80, middleX + 80);
  const y = Math.min(middleY, floor - (RADIUS + TICK_PIXELS * 2) * scale);
  const drawn = MathUtils.smoothstep(seconds, 0, DRAWN_SECONDS);
  const closed = MathUtils.smoothstep(seconds, CLOSES_AT_SECONDS, TEST_SECONDS);

  if (closed > 0) {
    const half = width * HORIZON_SHARE * closed;

    scope.line([middleX - half, middleY, middleX + half, middleY]);
    if (isCalm) return;

    scope.ring({ x: middleX, y }, RADIUS * (1 - closed), "dim");

    return;
  }

  scope.ring({ x: middleX, y }, RADIUS, "green", { share: drawn });
  paintTicks(scope, {
    y,
    radius: RADIUS,
    turn: isCalm ? 0 : (drawn - 1) * PI,
  });
  paintTests(scope, y, seconds);
};
