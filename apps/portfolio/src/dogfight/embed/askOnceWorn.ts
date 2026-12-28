import type { Dogfight } from "../combat/Dogfight";
import { useDogfight, type Wish } from "../combat/useDogfight";
import { useVr } from "../vr/useVr";
import { askWhenAble, giveUpHeld } from "./askWhenAble";

/**
 * Asks for a fight once the headset shows this page: it was asked for in the
 * hangar, in VR, and is not to begin on a flat page meanwhile. Whoever asks for
 * something else by then has changed their mind.
 * @returns How to forget it
 */
export const askOnceWorn = (dogfight: Dogfight, wish: Wish): (() => void) => {
  const stop = useVr.subscribe(({ isShown }) => {
    if (!isShown) return;

    stop();
    if (useDogfight.getState().lastWish === null) askWhenAble(dogfight, wish);
  });

  return () => {
    stop();
    giveUpHeld();
  };
};
