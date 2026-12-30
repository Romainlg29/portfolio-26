import { create } from "zustand";
import type { Wish } from "@/dogfight/combat/useDogfight";
import { useLook } from "@/camera/look";
import { isWorn } from "@/headset/useHeadset";
import { isHeadset } from "@/quality/isHeadset";
import { readPage, showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import { act, usePower } from "@/jet/power";
import { navigate } from "@/router";
import {
  ACCOUNT_TAB,
  CANCEL,
  KEYS_TAB,
  LOBBY_TABS,
  type LobbyTab,
  tabKeyOf,
} from "./fightSteps";
import { wishOn } from "./stepKeys";
import type { Heard } from "./board";
import { openControllers, pressControllers } from "./controllers";
import {
  hangarLight,
  LIGHTS_OUT_SECONDS,
  turnLightsOff,
  turnLightsOn,
} from "./hangarLight";
import {
  type FrameStatus,
  type FrameView,
  type HangarMessage,
  isInPage,
  OPEN,
  WORN,
  writeWish,
} from "./protocol";
import { hasRunOut } from "./memoryGuard";
import { pressLook } from "./useLook";
import { pressWornKeys } from "./wornKeys";
import { openWornAccount, pressWornAccount } from "./wornAccount";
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
  /** Whether the hangar goes dark, or is, for the visitor to be taken away */
  isLeaving: boolean;
};

const EMPTY: Deck = {
  isLoaded: false,
  view: "rest",
  status: null,
  asked: null,
  missed: null,
  send: null,
  isLeaving: false,
};

export const useDeck = create<Deck>()(() => EMPTY);

/**
 * `/?together` keeps both on a headset too, to try whether its memory is enough.
 * Nothing links to it. It is read at once, as the address changes with the view.
 */
const isTogetherAsked =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).has("together");

/** Asked as the page opens: later the note is of this one. */
const isShortOfMemory = hasRunOut();

/**
 * Whether the fight can be kept in a frame beside the hangar. A headset goes to the
 * dogfight's own page, and so does a phone that has once run out of memory for both.
 */
export const canEmbed = (): boolean =>
  isTogetherAsked || (!isShortOfMemory && !isHeadset());

let untilDark: ReturnType<typeof setTimeout> | undefined;

/** Has the lights go out, and then takes the visitor out of the hangar. */
const leaveInTheDark = (leave: () => void): void => {
  if (useDeck.getState().isLeaving) return;

  useDeck.setState({ isLeaving: true });
  // The pilot sits up, as in the jet that flies
  useCockpit.setState({ isReading: false });
  useLook.getState().lookAhead();
  turnLightsOff();
  untilDark = setTimeout(() => {
    untilDark = undefined;
    leave();
  }, LIGHTS_OUT_SECONDS * 1000);
};

/** Has the lights come on again, whether anybody has left or not. */
export const stayInHangar = (): void => {
  clearTimeout(untilDark);
  untilDark = undefined;
  useDeck.setState({ isLeaving: false });
  turnLightsOn();
};

type Asked = { wish?: Wish; open?: LobbyTab["page"] | undefined };

const goToPage = ({ wish, open }: Asked = {}): void => {
  const word = wish ? writeWish(wish) : null;

  leaveInTheDark(() => {
    const asked = new URLSearchParams(word === null ? {} : { wish: word });

    if (open !== undefined) asked.set(OPEN, open);
    // The headset gives each page back to its browser: the next one is to know
    if (isWorn()) asked.set(WORN, "");
    location.assign(asked.size === 0 ? PAGE : `${PAGE}?${asked}`);
  });
};

/** Lost on a frame that does not listen yet: its hello is answered in full. */
const tell = (message: HangarMessage): void =>
  useDeck.getState().send?.(message);

const show = (view: FrameView): void => {
  useDeck.setState({ view });
  tell({ type: "view", view });
};

/** Goes over to the fight, once the hangar is dark and there is a picture of it. */
const enterFight = (): void => {
  const { isLeaving, status } = useDeck.getState();
  const isDark = isLeaving && untilDark === undefined;

  if (!isDark || status?.stage !== "fight" || !status.isReady) return;

  // It is not drawn from here on: a slow one would be left in half light
  hangarLight.cutTo(0);
  show("flight");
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
    goToPage({ wish });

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
  if (!canEmbed()) {
    goToPage({ open: LOBBY_TABS.find((tab) => tabKeyOf(tab).id === id)?.page });
  } else if (useDeck.getState().send) tell({ type: "press", id });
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
  // Nobody is there to press it any more
  if (useDeck.getState().isLeaving || pressControllers(id)) return;
  if (pressWornKeys(id) || pressWornAccount(id) || pressLook(id)) return;
  if (isWorn() && id === tabKeyOf(ACCOUNT_TAB).id) {
    openWornAccount();

    return;
  }
  if (isWorn() && id === tabKeyOf(KEYS_TAB).id) {
    openControllers();

    return;
  }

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

/** The account, from the first page of the jet's screen. */
export const openAccount = (): void => {
  // Else the dogfight's own page is to show it
  if (canEmbed() || isWorn()) readPage("dogfight");
  pressBoard(tabKeyOf(ACCOUNT_TAB).id);
};

export const typeOnBoard = (heard: Heard): void =>
  tell({ type: "heard", ...heard });

/**
 * Whether somebody is waited for and the server has not said so yet: it has not
 * answered, or the frame is not there.
 */
export const waitsForServer = ({ asked, status }: Deck): boolean => {
  const wish = asked ?? status?.wish ?? null;
  const isAgainstPeople = wish !== null && !isInPage(wish);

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
  const { view, asked, status, missed, isLeaving } = useDeck.getState();
  const wish = asked ?? status?.wish ?? null;
  useDeck.setState({ send, status: null, asked: wish, missed: null });
  // A fight that was flown is gone with the page before
  show("rest");
  if (isLeaving) stayInHangar();
  if (view === "flight") showMenu();
  if (wish) tell({ type: "ask", wish });
  tell({ type: "press", id: stepKeyId(useStep.getState().step) });
  if (missed !== null) tell({ type: "press", id: missed });
};

/** Takes in what the frame says, and moves between hangar and fight by it. */
export const hearStatus = (status: FrameStatus): void => {
  const { view, asked, isLeaving } = useDeck.getState();
  // From here on the frame says itself what is waited for
  const isHeard =
    status.wish !== null || status.refusal !== null || status.stage === "fight";

  useDeck.setState({ status, asked: isHeard ? null : asked });

  if (status.stage === "fight" && view !== "flight") {
    leaveInTheDark(enterFight);
    enterFight();
  } else if (status.stage === "lobby" && (view === "flight" || isLeaving)) {
    show("rest");
    showMenu();
    stayInHangar();
  }
};

/** The frame cannot draw: its own page says why, to who wants to fly. */
export const dropDeck = (): void => {
  const { view, asked, status } = useDeck.getState();
  const isWanted =
    view !== "rest" || asked !== null || (status?.wish ?? null) !== null;

  if (isWanted) {
    useDeck.setState(EMPTY);
    location.assign(PAGE);
  } else resetDeck();
};

export const resetDeck = (): void => {
  useDeck.setState(EMPTY);
  stayInHangar();
};
