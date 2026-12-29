import { MathUtils, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import { gunLead } from "../combat/gunLead";
import { isFireHeld } from "../combat/isFireHeld";
import type { View } from "../net/messages";
import type { Target } from "./readSituation";
import type { Scope, Spot } from "./Scope";

const GUN_METERS = 1300;
/** With the nose farther off, no round goes near the target. */
const GUN_RADIANS = MathUtils.degToRad(25);

const pipper: Spot = { x: 0, y: 0, isAhead: false };
const below = { x: 0, y: 0 };
const lead = new Vector3();
const nose = new Vector3();

/**
 * Where to put the nose for the rounds to be there when the jet is. It shows
 * only when a burst can hit, which takes knowing how far the jet is.
 */
export const paintPipper = (
  scope: Scope,
  target: Target,
  view: View,
  { own, gunAid }: Combat,
): void => {
  const { drift, acceleration, meters, towards } = target;

  if (drift === null || acceleration === null) return;
  if (meters === null || meters >= GUN_METERS) return;
  if (
    nose.set(0, 0, -1).applyQuaternion(own.attitude).angleTo(towards) >=
    GUN_RADIANS
  ) {
    return;
  }
  if (view.you.rounds === 0 || isFireHeld(view)) return;

  gunLead(lead, { towards, drift, acceleration });
  scope.spotOf(lead, pipper);
  if (!pipper.isAhead) return;

  const { x, y } = pipper;
  const { scale } = scope;
  const radius = 21;

  scope.ring(pipper, radius, "dim");
  // What is left of the gun's reach runs back to the top as it closes
  scope.ring(pipper, radius, "green", {
    share: meters / GUN_METERS,
    thickness: 3,
  });
  scope.ring(pipper, 1.4, "green", { thickness: 2.4 });
  // The flight computer has the nose: the rounds go once it is there
  if (gunAid.isHolding) {
    below.x = x;
    below.y = y + (radius + 16) * scale;
    scope.text("AID", below, { size: 13, align: "center" });
  }
  scope.strokes([
    [x - (radius + 5) * scale, y, x - radius * scale, y],
    [x + radius * scale, y, x + (radius + 5) * scale, y],
    [x, y + radius * scale, x, y + (radius + 5) * scale],
  ]);
};
