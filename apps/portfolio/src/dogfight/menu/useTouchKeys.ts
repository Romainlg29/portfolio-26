import { useEffect } from "react";
import { create } from "zustand";
import type { Dogfight } from "../combat/Dogfight";
import { readTouchKeys, type TouchKeys } from "./readTouchKeys";

/** As often as an eye would tell: the keys are not drawn with the picture. */
const READ_MILLISECONDS = 100;

const NOTHING_YET: TouchKeys = {
  gun: "waiting",
  rounds: 0,
  missile: "waiting",
  missiles: 0,
  weapon: "aam_short_range",
  flares: 0,
  chaff: 0,
  lockProgress: 0,
  isOnFoe: false,
  hasChoice: false,
  isRadarOn: false,
  isEngineBurning: false,
  isLimiterOff: false,
  isBrakeOut: false,
  isGunsOnly: false,
  throttlePercent: 0,
};

export const useTouchKeys = create<TouchKeys>()(() => NOTHING_YET);

const readNow = ({ combat }: Dogfight): void => {
  const { view, input, head } = combat;

  if (!view) return;

  // Each key listens to its own part, and is drawn again only for that
  useTouchKeys.setState(
    readTouchKeys({
      view,
      isSafe: input.isSafe,
      isOnFoe: head.isOnFoe,
      hasChoice: combat.others.hasChoice,
      isLimiterOff: input.controls.isLimiterOff,
      isBrakeOut: input.isBrakeOut,
      isGunsOnly: combat.isGunsOnly,
      throttle: input.controls.throttle,
    }),
  );
};

/** Keeps what the keys show up to date, for as long as they are there. */
export const useTouchKeysReader = (dogfight: Dogfight): void => {
  useEffect(() => {
    readNow(dogfight);

    const timer = setInterval(() => readNow(dogfight), READ_MILLISECONDS);

    return () => clearInterval(timer);
  }, [dogfight]);
};
