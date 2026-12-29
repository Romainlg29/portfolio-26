import type { Stage, Wish } from "@/dogfight/combat/useDogfight";
import {
  type Battle,
  type Refusal,
  SKIES,
  type Sky,
} from "@/dogfight/net/messages";
import type { Board, Heard } from "./board";
import { canBeShown, isLesson } from "./lessons";

/*
 * What the hangar and the dogfight in its frame say to each other. They are two
 * documents of one origin: each has its own renderer, styles and keys, and only
 * these words go between them.
 */

const MARK = "dogfight-deck";

/** Where the frame stands: out of sight, or over all of the hangar. */
export type FrameView = "rest" | "flight";

export type FrameStatus = {
  /** Whether the picture is made: a fight can then be shown at once */
  isReady: boolean;
  stage: Stage;
  isOnline: boolean | null;
  /** How long somebody has been looked for, or null while nobody is */
  queueSeconds: number | null;
  inviteCode: string | null;
  refusal: Refusal | null;
  callsign: string | null;
  /** What is waited for: a page that opens again is to be asked it again */
  wish: Wish | null;
  /** Its menu, for the screen of the jet in the hangar */
  board: Board | null;
};

export type HangarMessage =
  | { type: "view"; view: FrameView }
  | { type: "ask"; wish: Wish }
  | { type: "cancel" }
  /** A key of the menu, by its name */
  | { type: "press"; id: string }
  /** What was typed while the menu listens */
  | ({ type: "heard" } & Heard);

export type FrameMessage =
  /** A page that has just opened, and knows nothing yet */
  | { type: "hello" }
  | { type: "status"; status: FrameStatus }
  | { type: "broke" };

export const post = (
  target: Window,
  message: HangarMessage | FrameMessage,
): void => target.postMessage({ [MARK]: message }, location.origin);

/** The message of an event, if it is one of these and from the one expected. */
export const readPost = <Said extends HangarMessage | FrameMessage>(
  { origin, source, data }: MessageEvent,
  from: Window | null | undefined,
): Said | null => {
  if (from === null || from === undefined || source !== from) return null;
  if (origin !== location.origin) return null;

  return (data as { [MARK]?: Said } | null)?.[MARK] ?? null;
};

/** Whether a wish is flown in the page itself, with no server. */
export const isInPage = (wish: Wish): boolean =>
  wish.type === "train" ||
  wish.type === "playground" ||
  wish.type === "lesson" ||
  wish.type === "daily";

/** Of the address: the hangar was seen in a headset, and so is the fight to be. */
export const WORN = "worn";

/** Of the address too: which page of the menu was pressed in the hangar. */
export const OPEN = "open";

/** Before the name of a lesson. */
const LESSON = "lesson-";
/** And of one that the instructor flies. */
const SHOWN = "shown-";

/** What is not a dogfight is written before what is asked for: `bvr-ace`. */
const NAMED_BATTLES = ["bvr", "guns"] as const satisfies readonly Battle[];

/** Who asks for one of these is asked for its sky as well. */
export type WishUnderSky = Extract<Wish, { sky?: Sky }>;

const isByCode = (
  wish: Wish,
): wish is Extract<Wish, { type: "join" | "watch" }> =>
  wish.type === "join" || wish.type === "watch";

/** Whether the sky is the visitor's to choose. For a ranked fight it is drawn. */
export const hasSky = (wish: Wish): wish is WishUnderSky =>
  wish.type !== "queue" &&
  wish.type !== "lesson" &&
  wish.type !== "daily" &&
  !isByCode(wish) &&
  wish.type !== "room";

/** Before all of it, where it is not flown on a clear day: `night-bvr-ace`. */
const writeSky = (sky: Sky | undefined): string =>
  sky === undefined || sky === "day" ? "" : `${sky}-`;

/** What is asked for by one key. The rest takes a code, or a page of its own. */
export type PlainWish = Exclude<
  Wish,
  { type: "join" | "room" | "watch" | "daily" }
>;

/** A wish as an address can carry it: an invitation's code is not carried. */
export const writeWish = (wish: Wish): string | null => {
  if (isByCode(wish) || wish.type === "room" || wish.type === "daily") {
    return null;
  }

  return `${hasSky(wish) ? writeSky(wish.sky) : ""}${writeFight(wish)}`;
};

const writeFight = (wish: PlainWish): string => {
  if (wish.type === "playground") return wish.drill;
  if (wish.type === "lesson") {
    return `${wish.isShown === true ? SHOWN : LESSON}${wish.lesson}`;
  }

  const word = wish.type === "train" ? wish.skill : wish.type;

  const battle = NAMED_BATTLES.find((name) => name === wish.battle);

  return battle ? `${battle}-${word}` : word;
};

const readLesson = (word: string): PlainWish | null => {
  const lesson = word.slice(LESSON.length);

  return isLesson(lesson) ? { type: "lesson", lesson } : null;
};

const readShown = (word: string): PlainWish | null => {
  const lesson = word.slice(SHOWN.length);

  return isLesson(lesson) && canBeShown(lesson)
    ? { type: "lesson", lesson, isShown: true }
    : null;
};

const readDogfight = (word: string): PlainWish | null => {
  if (word.startsWith(LESSON)) return readLesson(word);
  if (word.startsWith(SHOWN)) return readShown(word);
  if (word === "queue" || word === "host") return { type: word };
  if (
    word === "rookie" ||
    word === "veteran" ||
    word === "ace" ||
    word === "ai"
  ) {
    return { type: "train", skill: word };
  }
  if (word === "free" || word === "drones" || word === "bandit") {
    return { type: "playground", drill: word };
  }

  return null;
};

export const readWish = (word: string | null): Wish | null => {
  if (word === null) return null;

  const sky = SKIES.find((name) => word.startsWith(`${name}-`));

  if (sky === undefined) return readFight(word);

  const wish = readFight(word.slice(sky.length + 1));

  return wish && hasSky(wish) ? { ...wish, sky } : null;
};

const readFight = (word: string): Wish | null => {
  const battle = NAMED_BATTLES.find((name) => word.startsWith(`${name}-`));

  if (battle === undefined) return readDogfight(word);

  const wish = readDogfight(word.slice(battle.length + 1));

  // The playground is always a dogfight, and a lesson what it is
  if (!wish || wish.type === "playground" || wish.type === "lesson") {
    return null;
  }

  return { ...wish, battle };
};
