import { create } from "zustand";
import type { Wish } from "@/dogfight/combat/useDogfight";
import { isHeadset } from "@/quality/isHeadset";
import { readPage, showPage } from "@/jet/cockpit/useCockpit";
import { act, usePower } from "@/jet/power";
import { navigate } from "@/router";
import { CANCEL, wishOn } from "./fightSteps";
import type { Heard } from "./board";
import {
  type FrameStatus,
  type FrameView,
  type HangarMessage,
  writeWish,
} from "./protocol";
import { goToStep, stepKeyId, type Step, stepOn, useStep } from "./useStep";

const PAGE = "/dogfight/";
const SEAT = "/cockpit";
/** The key that leads from the menu to the jet's own pages. */
export const LEAVE_MENU = "leave-menu";

type Deck = {
  /** Whether the frame is there: it then loads, or has */
  isLoaded: boolean;
  view: FrameView;
  /** The frame's last word, or null until it listens */
  status: FrameStatus | null;
  /** Asked from the hangar, and not heard of from the frame since */
  asked: Wish | null;
  /** A key that was pressed before the frame was there to hear of it */
  missed: string | null;
  send: ((message: HangarMessage) => void) | null;
};

const EMPTY: Deck = {
  isLoaded: false,
  view: "rest",
  status: null,
  asked: null,
  missed: null,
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

  location.assign(word === null ? PAGE : `${PAGE}?wish=${word}`);
};

/** Lost on a frame that does not listen yet: its hello is answered in full. */
const tell = (message: HangarMessage): void =>
  useDeck.getState().send?.(message);

const show = (view: FrameView): void => {
  useDeck.setState({ view });
  tell({ type: "view", view });
};

/** Has the dogfight get ready, out of sight. */
export const preloadDeck = (): void => {
  if (canEmbed()) useDeck.setState({ isLoaded: true });
};

/** Sits the visitor down before the jet's screen, with the menu on it. */
const showMenu = (): void => {
  // A screen without power shows nothing
  if (!usePower.getState().isPowered) act("external-on");
  readPage("dogfight");
  navigate(SEAT);
};

/** The menu of the dogfight, on the screen of the jet. */
export const openDogfight = (): void => {
  if (!canEmbed()) {
    goToPage();

    return;
  }

  preloadDeck();
  showMenu();
};

/** Asks for a fight from the hangar, as the plane's screen does. */
export const askDogfight = (wish: Wish): void => {
  if (!canEmbed()) {
    goToPage(wish);

    return;
  }

  preloadDeck();
  useDeck.setState({ asked: wish });
  tell({ type: "ask", wish });
};

export const cancelSearch = (): void => {
  useDeck.setState({ asked: null });
  tell({ type: "cancel" });
};

/** Only the dogfight itself knows this key, and may not be there yet. */
const passOn = (id: string): void => {
  if (!canEmbed()) goToPage();
  else if (useDeck.getState().send) tell({ type: "press", id });
  else {
    preloadDeck();
    useDeck.setState({ missed: id });
  }
};

/** The hangar keeps count too, for a frame that opens later or again. */
const takeStep = (step: Step): void => {
  goToStep(step);
  useDeck.setState({ missed: null });
  tell({ type: "press", id: stepKeyId(step) });
};

/** Presses a key of the menu that the jet's screen shows. */
export const pressBoard = (id: string): void => {
  const wish = wishOn(id);
  const step = stepOn(id);

  if (step !== null) takeStep(step);
  else if (wish) {
    goToStep("home");
    askDogfight(wish);
  } else if (id === CANCEL) cancelSearch();
  else if (id === LEAVE_MENU) showPage("home");
  else passOn(id);
};

export const typeOnBoard = (heard: Heard): void =>
  tell({ type: "heard", ...heard });

/**
 * Whether somebody is waited for and the server has not said so yet: it has not
 * answered, or the frame is not there.
 */
export const waitsForServer = ({ asked, status }: Deck): boolean => {
  const wish = asked ?? status?.wish ?? null;
  const isAgainstPeople =
    wish !== null && wish.type !== "train" && wish.type !== "playground";

  return (
    isAgainstPeople &&
    (status?.queueSeconds ?? null) === null &&
    (status?.inviteCode ?? null) === null
  );
};

/**
 * Answers a page that has just opened, the first time or again: where it
 * stands, and what is still to be met.
 */
export const hearHello = (send: (message: HangarMessage) => void): void => {
  const { view, asked, status, missed } = useDeck.getState();
  const wish = asked ?? status?.wish ?? null;
  useDeck.setState({ send, status: null, asked: wish, missed: null });
  // A fight that was flown is gone with the page before
  show("rest");
  if (view === "flight") showMenu();
  if (wish) tell({ type: "ask", wish });
  tell({ type: "press", id: stepKeyId(useStep.getState().step) });
  if (missed !== null) tell({ type: "press", id: missed });
};

/** Takes in what the frame says, and moves between hangar and fight by it. */
export const hearStatus = (status: FrameStatus): void => {
  const { view, asked } = useDeck.getState();
  // From here on the frame says itself what is waited for
  const isHeard =
    status.wish !== null || status.refusal !== null || status.stage === "fight";

  useDeck.setState({ status, asked: isHeard ? null : asked });

  if (status.stage === "fight" && view !== "flight") {
    show("flight");
  } else if (status.stage === "lobby" && view === "flight") {
    show("rest");
    showMenu();
  }
};

/** The frame cannot draw: its own page says why, to who wants to fly. */
export const dropDeck = (): void => {
  const { view, asked, status } = useDeck.getState();
  const isWanted =
    view !== "rest" || asked !== null || (status?.wish ?? null) !== null;

  useDeck.setState(EMPTY);
  if (isWanted) location.assign(PAGE);
};

export const resetDeck = (): void => useDeck.setState(EMPTY);
