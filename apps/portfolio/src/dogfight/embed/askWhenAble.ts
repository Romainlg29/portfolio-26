import { isInPage } from "@/deck/protocol";
import { goToStep } from "@/deck/useStep";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight, type Wish } from "../combat/useDogfight";
import { serverAddress } from "../serverAddress";
import { useAttempt } from "../school/useAttempt";
import { useEmbed } from "./useEmbed";

/** So long a lesson waits for the server at most. Then it is flown without, and does not count. */
const PATIENCE_MILLISECONDS = 4000;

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

/** Whether there is a picture, and somebody who sees it. */
const isSeen = (): boolean => {
  const { view, isReady } = useEmbed.getState();

  return isReady && view === "flight";
};

const ask = (dogfight: Dogfight, wish: Wish): void => {
  // The questions are answered: they begin anew once this is over
  goToStep("home");
  dogfight.ask(wish);
};

/** Has a lesson or a challenge begin with the server, which else would not count it. */
const holdForAttempt = (dogfight: Dogfight, wish: Wish): void => {
  const { lastWish } = useDogfight.getState();

  goToStep("home");
  useDogfight.setState({ refusal: null });
  useEmbed.setState({ held: wish });

  const goOn = (): void => {
    const state = useDogfight.getState();

    giveUpHeld();
    // Else something else was asked for meanwhile
    if (state.stage === "lobby" && state.lastWish === lastWish) {
      askHere(dogfight, wish);
    }
  };
  const timer = setTimeout(goOn, PATIENCE_MILLISECONDS);
  const stop = useAttempt.subscribe(({ next }) => {
    if (next) goOn();
  });

  stopWaiting = () => {
    clearTimeout(timer);
    stop();
  };
};

/** It is on at once, and somewhere else: the visor is dark by then. */
const askHere = (dogfight: Dogfight, wish: Wish): void => {
  if (isSeen()) dogfight.boot.leave(() => ask(dogfight, wish));
  else ask(dogfight, wish);
};

const waitsForAttempt = (wish: Wish): boolean =>
  (wish.type === "lesson" || wish.type === "daily") &&
  serverAddress() !== null &&
  useAttempt.getState().next === null;

/**
 * Asks for a fight, against people only once the server answers: what is asked
 * before that is lost. Only the last one asked is waited for.
 */
export const askWhenAble = (dogfight: Dogfight, wish: Wish): void => {
  giveUpHeld();

  const { isOnline, lastWish } = useDogfight.getState();

  if (waitsForAttempt(wish)) {
    holdForAttempt(dogfight, wish);

    return;
  }
  if (isInPage(wish)) {
    askHere(dogfight, wish);

    return;
  }
  if (isOnline === true) {
    ask(dogfight, wish);

    return;
  }

  goToStep("home");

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
