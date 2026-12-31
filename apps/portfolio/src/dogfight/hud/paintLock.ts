import { MathUtils } from "three";
import type { LaunchRefusal, View } from "../net/messages";
import type { Scope } from "./Scope";

type You = Pick<
  View["you"],
  "launchRefusal" | "helmetRadians" | "lockOn" | "weapon"
>;

/** What is written for each reason. A held fire is a warning of its own. */
const REFUSALS: Readonly<Record<LaunchRefusal, string | null>> = {
  noMissile: "NO MSL",
  fireHeld: null,
  noRadar: "NO TRACK",
  noHeat: "NO HEAT",
  tooClose: "TOO CLOSE",
  tooFar: "TOO FAR",
  offAxis: "OFF AXIS",
  noLock: "NO LOCK",
  reloading: "RELOAD",
};

/**
 * Why the missile cannot go, as the server says it. One that has no helmet
 * lock says nothing, and the display's own reckoning stands.
 */
export const refusalWords = (
  { launchRefusal, helmetRadians }: Omit<You, "weapon">,
  reckoned: string | null,
): string | null => {
  if (helmetRadians <= 0) return reckoned;

  return launchRefusal === null ? null : REFUSALS[launchRefusal];
};

/** What is locked by, for as long as the lock is worth telling. */
export const lockWords = ({
  lockOn,
  weapon,
}: Pick<You, "lockOn" | "weapon">): string | null => {
  // A view that never said has none, like one that says null
  if (!lockOn) return null;
  if (lockOn.by !== "helmet" && lockOn.progress < 1) return null;

  // Without its radar, a long range missile starts on datalink and inertia
  const unseen = weapon === "aam_long_range" ? "IOG" : "IR";
  const sensor = lockOn.sensor === "radar" ? "RDR" : unseen;

  // Taken by the helmet, a lock still has to build before anything can go
  return lockOn.progress < 1 ? `${sensor} LOCKING` : `${sensor} LOCK`;
};

/** How far under the middle of the sight the pilot has put the circle. */
export const aimPixels = (scope: Scope): number =>
  scope.pixelsOff(MathUtils.degToRad(scope.arrangement.aimDegrees));

/**
 * Where the helmet takes a lock: round what the head is turned to, or as far under
 * it as the pilot likes (`HeadLook.aimDownRadians`). Gone once it has one.
 */
export const paintHelmetCircle = (scope: Scope, { you }: View): void => {
  // No circle without a radius: a server from before the lock gives none
  if (!(you.helmetRadians > 0) || you.lockOn?.by === "helmet") return;

  scope.ring(
    { x: scope.middleX, y: scope.middleY + aimPixels(scope) },
    scope.pixelsOff(you.helmetRadians) / scope.scale,
    "dim",
  );
};
