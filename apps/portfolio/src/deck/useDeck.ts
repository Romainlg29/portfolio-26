import { create } from "zustand";
import { flyOut, stay } from "@/departure/useDeparture";
import type { Wish } from "@/dogfight/combat/useDogfight";
import { isHeadset } from "@/quality/isHeadset";
import { navigate } from "@/router";
import {
  type FrameStatus,
  type FrameView,
  type HangarMessage,
  writeWish,
} from "./protocol";

const PAGE = "/dogfight/?from=hangar";
/** By then the frame is as white as the day it covers. */
const COVERS_MILLISECONDS = 400;

/** As `FrameView`, and going out through the doors to a fight that is matched. */
export type DeckView = FrameView | "leaving";

type Deck = {
  /** Whether the frame is there: it then loads, or has */
  isLoaded: boolean;
  view: DeckView;
  /** The frame's last word, or null until it listens */
  status: FrameStatus | null;
  /** What it is to be told once it listens */
  waiting: readonly HangarMessage[];
  send: ((message: HangarMessage) => void) | null;
};

const EMPTY: Deck = {
  isLoaded: false,
  view: "rest",
  status: null,
  waiting: [],
  send: null,
};

export const useDeck = create<Deck>()(() => EMPTY);

/**
 * Whether the fight can be kept in a frame beside the hangar. A phone or a
 * headset has no memory for both, and goes to the dogfight's own page.
 */
export const canEmbed = (): boolean =>
  !matchMedia("(pointer: coarse)").matches && !isHeadset();

const goToPage = (wish?: Wish): void => {
  const word = wish ? writeWish(wish) : null;

  flyOut(() => location.assign(word === null ? PAGE : `${PAGE}&wish=${word}`));
};

const tell = (message: HangarMessage): void => {
  const { send } = useDeck.getState();

  if (send) send(message);
  else {
    useDeck.setState(({ waiting }) => ({ waiting: [...waiting, message] }));
  }
};

const show = (view: DeckView): void => {
  useDeck.setState({ view });
  tell({ type: "view", view: view === "leaving" ? "rest" : view });
};

/** Has the dogfight get ready, out of sight. */
export const preloadDeck = (): void => {
  if (canEmbed()) useDeck.setState({ isLoaded: true });
};

/** The menu of the dogfight, over the hangar. */
export const openDogfight = (): void => {
  if (!canEmbed()) {
    goToPage();

    return;
  }

  preloadDeck();
  show("menu");
};

/** Asks for a fight from the hangar, as the plane's screen does. */
export const askDogfight = (wish: Wish): void => {
  if (!canEmbed()) {
    goToPage(wish);

    return;
  }

  preloadDeck();
  tell({ type: "ask", wish });
};

export const cancelSearch = (): void => tell({ type: "cancel" });

const enterFight = (): void => {
  show("flight");
  // Out of sight by then, the hangar's camera comes back in from the doors
  setTimeout(stay, COVERS_MILLISECONDS);
};

/** Takes in what the frame says, and moves between hangar and fight by it. */
export const hearStatus = (status: FrameStatus): void => {
  const { view } = useDeck.getState();

  useDeck.setState({ status });

  if (status.stage === "fight" && (view === "rest" || view === "menu")) {
    show("leaving");
    flyOut(enterFight);
  } else if (status.stage === "lobby" && view === "flight") {
    show("menu");
  }
};

/** Back in the hangar, at a place of it when one is named. */
export const leaveDeck = (path: string | null): void => {
  show("rest");
  if (path !== null) navigate(path);
};

/** The frame cannot draw: its own page says why. */
export const dropDeck = (): void => {
  const { view } = useDeck.getState();

  useDeck.setState(EMPTY);
  if (view !== "rest") location.assign(PAGE);
};

export const resetDeck = (): void => useDeck.setState(EMPTY);
