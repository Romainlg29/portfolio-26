import { useEffect } from "react";
import type { Combat } from "../combat/Combat";
import { fallenOf } from "../combat/fallenOf";
import { isFlying, useDogfight } from "../combat/useDogfight";
import { useEmbed } from "../embed/useEmbed";
import { isInVr } from "../vr/useVr";
import { feelOf, feelOfThump, readGoing } from "./feelOf";
import { canFeel, isVibrationOn, vibrator } from "./vibration";

const FOLLOW_MILLISECONDS = 50;
/** The strongest first. */
const GOING = ["warning", "gun", "buffet"] as const;

const isShown = (): boolean =>
  document.visibilityState === "visible" &&
  useEmbed.getState().view === "flight" &&
  !isInVr() &&
  isVibrationOn();

/** Makes the fight felt in the hand that holds the phone. */
export const useVibration = (combat: Combat): void => {
  useEffect(() => {
    if (!canFeel()) return;

    const follow = (): void => {
      const now = performance.now();

      if (!isShown()) {
        vibrator.stop();

        return;
      }
      if (!isFlying()) return;

      const going = readGoing(combat);

      for (const name of GOING) {
        if (going[name]) vibrator.feel(name, now);
        else vibrator.end(name, now);
      }
    };
    const timer = setInterval(follow, FOLLOW_MILLISECONDS);
    const stopHearing = combat.onEvent((event) => {
      const feel = feelOf(event, combat.side);

      if (feel && isFlying() && isShown()) {
        vibrator.feel(feel, performance.now());
      }
    });
    const stopLanding = combat.landing.onThump((thump) => {
      if (isFlying() && isShown()) {
        vibrator.feel(feelOfThump(thump), performance.now());
      }
    });
    const stopTearing = combat.tears.onTear(() => {
      if (isFlying() && isShown()) vibrator.feel("struck", performance.now());
    });
    const stopWatching = useDogfight.subscribe((state, before) => {
      if (isFlying(state) || !isFlying(before)) return;

      vibrator.stop();
      if (state.result && fallenOf(state.result).own && isShown()) {
        vibrator.feel("crash", performance.now());
      }
    });

    return () => {
      clearInterval(timer);
      stopHearing();
      stopLanding();
      stopTearing();
      stopWatching();
      vibrator.stop();
    };
  }, [combat]);
};
