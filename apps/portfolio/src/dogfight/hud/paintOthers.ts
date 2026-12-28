import type { Target } from "./readSituation";
import type { Scope, Spot } from "./Scope";

const NAUTICAL_MILES = 1 / 1852;
/** Half of the box, much smaller than the target's. */
const HALF_PIXELS = 6;

const spot: Spot = { x: 0, y: 0, isAhead: false };

/**
 * The jets that the pilot does not go for: a small dim box each, and how far it
 * is. Those out of the picture are on the radar's page alone.
 */
export const paintOthers = (scope: Scope, others: readonly Target[]): void => {
  const half = HALF_PIXELS * scope.scale;

  for (const { towards, meters, ageSeconds } of others) {
    const { x, y } = scope.spotOf(towards, spot);

    if (!scope.isOnPicture(spot, 24)) continue;

    scope.shape(
      [
        [x - half, y - half],
        [x + half, y - half],
        [x + half, y + half],
        [x - half, y + half],
      ],
      "dim",
      // Only known to have been there
      { dashes: ageSeconds >= 1 ? [3, 3] : [] },
    );
    if (meters === null) continue;

    scope.text(
      (meters * NAUTICAL_MILES).toFixed(1),
      { x, y: y + half + 9 * scope.scale },
      { size: 10, ink: "dim", align: "center" },
    );
  }
};
