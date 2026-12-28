import type { CockpitAim } from "@/jet/cockpit/CockpitAim";

let inReach: CockpitAim | null = null;

/** The cockpit whose seat the visitor is in, for a hand to find its switches. */
export const cockpitInReach = (): CockpitAim | null => inReach;

/** @returns How to take it away again, as the seat is left */
export const putInReach = (aim: CockpitAim): (() => void) => {
  inReach = aim;

  return () => {
    if (inReach === aim) inReach = null;
  };
};
