import { create } from "zustand";
import type {
  Battle,
  Drill,
  Ended,
  Matched,
  Mode,
  Pilot,
  Refusal,
  Skill,
  Sky,
} from "../net/messages";

/** Where the visitor is: before a fight, in one, or after it. */
export type Stage = "lobby" | "fight" | "debrief";

/** What was asked for, to ask for the same again. Without a battle: a dogfight. */
export type Wish =
  | { type: "train"; skill: Skill; battle?: Battle; sky?: Sky }
  | { type: "playground"; drill: Drill; sky?: Sky }
  | { type: "queue"; battle?: Battle }
  | { type: "host"; battle?: Battle; sky?: Sky }
  | { type: "join"; code: string };

type DogfightState = {
  stage: Stage;
  /** Null where the site has no combat server */
  isOnline: boolean | null;
  pilot: Pilot | null;
  /** Since it began to look for somebody, and how many do */
  queue: { seconds: number; pilotsWaiting: number } | null;
  /** The code a friend joins by */
  inviteCode: string | null;
  refusal: Refusal | null;
  opponent: Matched["opponent"] | null;
  mode: Mode | null;
  isOpponentAway: boolean;
  result: Ended | null;
  lastWish: Wish | null;
  isPaused: boolean;
  /** Whether the picture has the mouse, whose pointer is then gone */
  isMouseTaken: boolean;
  /** Whether the end of the fight is shown again, from outside */
  isReplaying: boolean;
  /** Whether the end was seen, and it is time to talk about it */
  isEndSeen: boolean;
};

/** What changes a few times in a fight. What changes each frame is `Combat`'s. */
export const useDogfight = create<DogfightState>()(() => ({
  stage: "lobby",
  isOnline: null,
  pilot: null,
  queue: null,
  inviteCode: null,
  refusal: null,
  opponent: null,
  mode: null,
  isOpponentAway: false,
  result: null,
  lastWish: null,
  isPaused: false,
  isMouseTaken: false,
  isReplaying: false,
  isEndSeen: false,
}));

/** Whether what is flown, or was last, is the playground and not a fight. */
export const isPlayground = ({
  mode,
  lastWish,
}: Pick<DogfightState, "mode" | "lastWish">): boolean =>
  mode === "training" && lastWish?.type === "playground";

/** The battle that was last asked for. */
export const battleOf = ({
  lastWish,
}: Pick<DogfightState, "lastWish">): Battle =>
  (lastWish && "battle" in lastWish ? lastWish.battle : null) ?? "dogfight";

/** Whether there is a fight, and no menu over it. */
export const isFlying = (
  {
    stage,
    isPaused,
  }: Pick<DogfightState, "stage" | "isPaused"> = useDogfight.getState(),
): boolean => stage === "fight" && !isPaused;
