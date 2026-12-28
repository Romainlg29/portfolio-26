import type { Combat } from "../combat/Combat";
import { callsignOf } from "../combat/useDogfight";
import type { View } from "../net/messages";
import { Vector3 } from "three";
import type { Scope, Spot } from "./Scope";

const NAUTICAL_MILES = 1 / 1852;
/** As large as another jet's box, for the two to be told apart by their shape. */
const RADIUS_PIXELS = 7;

const spot: Spot = { x: 0, y: 0, isAhead: false };
const towards = new Vector3();

/**
 * The jets of the visitor's own team: a ring, their name, and how far they are.
 * Only an enemy has corners, so nobody is taken for the other in a hurry.
 */
export const paintFriends = (
  scope: Scope,
  { others, own }: Combat,
  view: View,
): void => {
  for (const { id, isFriend } of view.others) {
    const jet = isFriend ? others.seen.get(id) : undefined;

    if (!jet) continue;

    const meters = towards.subVectors(jet.position, own.position).length();

    scope.spotOf(towards, spot);
    if (!scope.isOnPicture(spot, 24)) continue;

    const { x, y } = spot;
    const { scale } = scope;

    scope.ring(spot, RADIUS_PIXELS, "friend", { thickness: 1.6 });
    scope.text(
      callsignOf(id) ?? "FRIEND",
      { x, y: y - (RADIUS_PIXELS + 9) * scale },
      { size: 10, ink: "friend", align: "center" },
    );
    scope.text(
      (meters * NAUTICAL_MILES).toFixed(1),
      { x, y: y + (RADIUS_PIXELS + 9) * scale },
      { size: 10, ink: "friend", align: "center" },
    );
  }
};
