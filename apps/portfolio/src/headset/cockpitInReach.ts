import type { CockpitAim } from "@/jet/cockpit/CockpitAim";

let inReach: CockpitAim | null = null;
let isAway = false;

/** The cockpit whose seat the visitor is in, for a hand to find its switches. */
export const cockpitInReach = (): CockpitAim | null =>
  isAway ? null : inReach;

/** Whether the hands are elsewhere for now, with the seat as it was left. */
export const leaveSeat = (isLeft: boolean): void => void (isAway = isLeft);

/** @returns How to take it away again, as the seat is left */
export const putInReach = (aim: CockpitAim): (() => void) => {
  inReach = aim;

  return () => {
    if (inReach === aim) inReach = null;
  };
};
