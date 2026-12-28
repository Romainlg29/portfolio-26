import { goToStep } from "@/deck/useStep";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight, type Wish } from "../combat/useDogfight";
import { useEmbed } from "./useEmbed";

const nothing = (): void => {};
let stopWaiting = nothing;

/** Forgets what waits for the server. */
export const giveUpHeld = (): void => {
  stopWaiting();
  stopWaiting = nothing;
  useEmbed.setState({ held: null });
};

/** Looks for nobody any more, asked for already or not yet. */
export const giveUpSearch = (dogfight: Dogfight): void => {
  giveUpHeld();
  dogfight.cancel();
};

/**
 * Asks for a fight, against people only once the server answers: what is asked
 * before that is lost. Only the last one asked is waited for.
 */
export const askWhenAble = (dogfight: Dogfight, wish: Wish): void => {
  giveUpHeld();
  // The questions are answered: they begin anew once this is over
  goToStep("home");

  const { isOnline, lastWish } = useDogfight.getState();
  const isInPage = wish.type === "train" || wish.type === "playground";

  if (isInPage || isOnline === true) {
    dogfight.ask(wish);

    return;
  }

  useDogfight.setState({ refusal: null });
  useEmbed.setState({ held: wish });
  stopWaiting = useDogfight.subscribe((state) => {
    // Something else was asked for meanwhile: this one is not wanted any more
    const isPassedOver = state.stage !== "lobby" || state.lastWish !== lastWish;

    if (!isPassedOver && state.isOnline !== true) return;

    giveUpHeld();
    if (!isPassedOver) dogfight.ask(wish);
  });
};
