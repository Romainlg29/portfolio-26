import { countLeft } from "@/jet/hardpoints";
import { isFireHeld } from "../combat/isFireHeld";
import { isEngineBurning } from "../hud/conditionOf";
import type { View } from "../net/messages";

/** What a key says of what it fires. */
export type KeyState =
  /** It would go now, and is worth it */
  | "ready"
  /** There is some of it */
  | "loaded"
  /** Not now: nobody may fire, or the missile has no shot */
  | "waiting"
  | "empty";

/** All that the keys under the thumbs show. */
export type TouchKeys = Readonly<{
  gun: KeyState;
  rounds: number;
  missile: KeyState;
  missiles: number;
  weapon: View["you"]["weapon"];
  flares: number;
  chaff: number;
  /** From 0 to 1, in tenths */
  lockProgress: number;
  isOnFoe: boolean;
  /** Whether there is another jet to go for */
  hasChoice: boolean;
  isRadarOn: boolean;
  isEngineBurning: boolean;
  isLimiterOff: boolean;
  isBrakeOut: boolean;
  /** Whether there are neither missiles nor what draws them off */
  isGunsOnly: boolean;
  throttlePercent: number;
}>;

type Read = {
  view: Pick<View, "isFireHeld" | "holdSeconds" | "sensors"> & {
    you: Pick<
      View["you"],
      | "stores"
      | "weapon"
      | "rounds"
      | "decoys"
      | "chaff"
      | "damage"
      | "lock"
      | "lockOn"
      | "launchRefusal"
    >;
  };
  isSafe: boolean;
  isOnFoe: boolean;
  hasChoice: boolean;
  isLimiterOff: boolean;
  isBrakeOut: boolean;
  isGunsOnly: boolean;
  throttle: number;
};

export const readTouchKeys = ({
  view,
  isSafe,
  isOnFoe,
  hasChoice,
  isLimiterOff,
  isBrakeOut,
  isGunsOnly,
  throttle,
}: Read): TouchKeys => {
  const { you, sensors } = view;
  const missiles = countLeft(you.stores, you.weapon);
  const isHeld = isSafe || isFireHeld(view as View);
  // An older server only says how far the lock is
  const progress = you.lockOn?.progress ?? you.lock;
  const isShot = you.launchRefusal === null && progress >= 1;

  return {
    gun: you.rounds === 0 ? "empty" : isHeld ? "waiting" : "loaded",
    rounds: you.rounds,
    missile: missiles === 0 ? "empty" : isHeld || !isShot ? "waiting" : "ready",
    missiles,
    weapon: you.weapon,
    flares: you.decoys,
    chaff: you.chaff,
    lockProgress: Math.floor(Math.min(Math.max(progress, 0), 1) * 10) / 10,
    isOnFoe,
    hasChoice,
    isRadarOn:
      sensors.radar.mode === "search" || sensors.radar.mode === "track",
    isEngineBurning: isEngineBurning(you),
    isLimiterOff,
    isBrakeOut,
    isGunsOnly,
    throttlePercent: Math.round(throttle * 100),
  };
};
