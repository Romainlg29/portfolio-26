import { create } from "zustand";
import type { Paint } from "@/deck/useLook";
import type { LessonId } from "@/deck/lessons";
import {
  type AccountState,
  type Battle,
  type Drill,
  type Ended,
  type Matched,
  type Mode,
  type ListedFight,
  type ListedRoom,
  type Pilot,
  type Player,
  type Refusal,
  type Room,
  type RoomTerms,
  type Skill,
  type Sky,
  SIDES,
} from "../net/messages";

/** Where the visitor is: before a fight, in one, or after it. */
export type Stage = "lobby" | "fight" | "debrief";

/** What was asked for, to ask for the same again. Without a battle: a dogfight. */
export type Wish =
  | { type: "train"; skill: Skill; battle?: Battle; sky?: Sky }
  | { type: "playground"; drill: Drill; sky?: Sky }
  /** One of the school, each under a sky of its own. Shown, the instructor flies it */
  | { type: "lesson"; lesson: LessonId; isShown?: boolean }
  /** The challenge of a day, counted since 1970 */
  | { type: "daily"; day: number }
  | { type: "queue"; battle?: Battle }
  | { type: "host"; battle?: Battle; sky?: Sky }
  | { type: "join"; code: string }
  | { type: "room"; terms: RoomTerms }
  /** Looks on, at the fight of a room */
  | { type: "watch"; code: string };

type DogfightState = {
  stage: Stage;
  /** Null where the site has no combat server */
  isOnline: boolean | null;
  pilot: Pilot | null;
  /** Whether the pilot is signed in, or could be */
  account: AccountState;
  /** Since it began to look for somebody, and how many do */
  queue: { seconds: number; pilotsWaiting: number } | null;
  /** The code a friend joins by */
  inviteCode: string | null;
  refusal: Refusal | null;
  opponent: Matched["opponent"] | null;
  /** The room that is waited in for a fight among many */
  room: Room | null;
  /** The public ones, or null until the server tells of them */
  rooms: readonly ListedRoom[] | null;
  /** The public fights that are on, to be watched */
  fights: readonly ListedFight[];
  /** Among many, all who fly. Between two it is empty */
  players: readonly Player[];
  mode: Mode | null;
  isOpponentAway: boolean;
  /** The code of the fight that is only watched, or was last */
  watching: string | null;
  /** Whether the others are watched, by one who is lost or flies none of them */
  isOut: boolean;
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
  account: "none",
  queue: null,
  inviteCode: null,
  refusal: null,
  opponent: null,
  room: null,
  rooms: null,
  fights: [],
  players: [],
  mode: null,
  isOpponentAway: false,
  watching: null,
  isOut: false,
  result: null,
  lastWish: null,
  isPaused: false,
  isMouseTaken: false,
  isReplaying: false,
  isEndSeen: false,
}));

/** The end was seen enough of: what is left is not shown. */
export const skipEnd = (): void => useDogfight.setState({ isEndSeen: true });

/** Whether what is flown, or was last, is the playground and not a fight. */
export const isPlayground = ({
  mode,
  lastWish,
}: Pick<DogfightState, "mode" | "lastWish">): boolean =>
  mode === "training" && lastWish?.type === "playground";

/** The lesson that is flown, or was last, or null for anything else. */
export const flownLesson = ({
  mode,
  lastWish,
}: Pick<DogfightState, "mode" | "lastWish">): LessonId | null =>
  mode === "training" && lastWish?.type === "lesson" ? lastWish.lesson : null;

/** The day whose challenge is flown, or was last, or null for anything else. */
export const flownDay = ({
  mode,
  lastWish,
}: Pick<DogfightState, "mode" | "lastWish">): number | null =>
  mode === "training" && lastWish?.type === "daily" ? lastWish.day : null;

/** Whether there are goals to be flown, by a lesson or by the challenge of a day. */
export const hasGoals = (
  state: Pick<DogfightState, "mode" | "lastWish">,
): boolean => flownLesson(state) !== null || flownDay(state) !== null;

/** Whether a bot is fought, or was last, for nothing but the training. */
export const isBotFight = ({
  mode,
  lastWish,
}: Pick<DogfightState, "mode" | "lastWish">): boolean =>
  mode === "training" && lastWish?.type === "train";

/** The battle that was last asked for. */
export const battleOf = ({
  lastWish,
}: Pick<DogfightState, "lastWish">): Battle =>
  (lastWish && "battle" in lastWish ? lastWish.battle : null) ?? "dogfight";

/** What the pilot of a jet goes by, among many. */
export const callsignOf = (place: number): string | null =>
  useDogfight.getState().players.find(({ side }) => side === SIDES[place])
    ?.callsign ?? null;

/** The paint of a jet that somebody else flies, by its place among all. */
export const paintAt = (place: number): Paint => {
  const { players, opponent } = useDogfight.getState();
  const look =
    players.length === 0
      ? opponent?.look
      : players.find(({ side }) => side === SIDES[place])?.look;

  return look?.paint ?? "grey";
};

/** Whether there is a fight, and no menu over it. */
export const isFlying = (
  {
    stage,
    isPaused,
  }: Pick<DogfightState, "stage" | "isPaused"> = useDogfight.getState(),
): boolean => stage === "fight" && !isPaused;
