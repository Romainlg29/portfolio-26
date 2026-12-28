import type { Stage, Wish } from "@/dogfight/combat/useDogfight";
import type { Refusal } from "@/dogfight/net/messages";
import type { Board, Heard } from "./board";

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

/** Before what is asked for, where it is not a dogfight. */
const BVR = "bvr-";

/** A wish as an address can carry it: an invitation's code is not carried. */
export const writeWish = (wish: Wish): string | null => {
  if (wish.type === "join") return null;
  if (wish.type === "playground") return wish.drill;

  const word = wish.type === "train" ? wish.skill : wish.type;

  return wish.battle === "bvr" ? `${BVR}${word}` : word;
};

const readDogfight = (word: string | null): Wish | null => {
  if (word === "queue" || word === "host") return { type: word };
  if (word === "rookie" || word === "veteran" || word === "ace") {
    return { type: "train", skill: word };
  }
  if (word === "free" || word === "drones" || word === "bandit") {
    return { type: "playground", drill: word };
  }

  return null;
};

export const readWish = (word: string | null): Wish | null => {
  if (word === null || !word.startsWith(BVR)) return readDogfight(word);

  const wish = readDogfight(word.slice(BVR.length));

  // The playground is always a dogfight
  if (!wish || wish.type === "playground" || wish.type === "join") return null;

  return { ...wish, battle: "bvr" };
};
