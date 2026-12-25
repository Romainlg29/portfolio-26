import { float } from "three/tsl";
import type { Node } from "three/webgpu";
import { MOST_POWER } from "./flameFront";
import { NOZZLE } from "./nozzle";

/**
 * aeronautic has a plume by its throttle alone, past dry over this much of it
 * in full. What it makes of that, of its burner lit, is the one thing of a
 * nozzle's own that comes to its shader: a flame's power is sent through it.
 */
const DRY_THROTTLE = 1;
const REHEAT_THROTTLES = 0.1;
/** Its first zone, and how much throttle that takes to light. */
const FIRST_ZONE = 0.35;
const FIRST_ZONE_STAGED = 0.3 * 0.3 * (3 - 2 * 0.3);
const LEAST_BURNER = FIRST_ZONE + (1 - FIRST_ZONE) * FIRST_ZONE_STAGED;

/** Where a smoothstep comes to a share. */
const unsmooth = (share: number): number =>
  0.5 - Math.sin(Math.asin(1 - 2 * share) / 3);

/**
 * The throttle a plume is given for it to be drawn at a power. By the engine's
 * own it stayed dark while the fan was not at its full speed yet, with the
 * reheat lit and all its light on the steel.
 * @param throttle The engine's own, for a dry one
 */
export const plumeThrottle = (throttle: number, power: number): number => {
  if (power <= 0) return Math.min(DRY_THROTTLE, throttle);

  const burner =
    LEAST_BURNER + (1 - LEAST_BURNER) * Math.min(1, power / MOST_POWER);

  return (
    DRY_THROTTLE +
    REHEAT_THROTTLES * unsmooth((burner - FIRST_ZONE) / (1 - FIRST_ZONE))
  );
};

/** How much of the burner is lit, back from what aeronautic dims by it. */
export const burnerOf = (bandStrength: Node<"float">): Node<"float"> =>
  bandStrength.div(NOZZLE.bandStrength);

/** The power a plume was given. @returns 0 to `MOST_POWER` */
export const powerOf = (burner: Node<"float">): Node<"float"> =>
  burner
    .sub(LEAST_BURNER)
    .max(0)
    .mul(float(MOST_POWER / (1 - LEAST_BURNER)));

/** Whether a plume is dry, and not only just lit. */
export const isDry = (burner: Node<"float">): Node<"bool"> =>
  burner.lessThan(FIRST_ZONE / 2);
