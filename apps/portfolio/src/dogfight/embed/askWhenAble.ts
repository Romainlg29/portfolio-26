import type { Dogfight } from "../combat/Dogfight";
import { useDogfight, type Wish } from "../combat/useDogfight";

/**
 * Asks for a fight, against people only once the server answers: what is asked
 * before that is lost.
 * @returns How to give up waiting for it
 */
export const askWhenAble = (dogfight: Dogfight, wish: Wish): (() => void) => {
  if (
    wish.type === "train" ||
    wish.type === "playground" ||
    useDogfight.getState().isOnline === true
  ) {
    dogfight.ask(wish);

    return () => {};
  }

  const stop = useDogfight.subscribe(({ isOnline }) => {
    if (isOnline !== true) return;

    stop();
    dogfight.ask(wish);
  });

  return stop;
};
