import type { Wish } from "@/dogfight/combat/useDogfight";
import type { Board, BoardKey, PictureName } from "./board";
import { readWish, writeWish } from "./protocol";
import { isOpponent, type Opponent, type Step, stepKeyId } from "./useStep";

const ASK = "ask-";
/** Takes back what is waited for. */
export const CANCEL = "cancel";
/** Where the code of an invitation is typed. */
export const JOIN = "join";

/** The wish that a key asks for, or null for one that asks for none. */
export const wishOn = (id: string): Wish | null =>
  id.startsWith(ASK) ? readWish(id.slice(ASK.length)) : null;

/** A key that asks for a fight. */
export const askKey = (
  wish: Exclude<Wish, { type: "join" }>,
  key: Omit<BoardKey, "id">,
): BoardKey => ({ id: `${ASK}${writeWish(wish)}`, ...key });

export type StepPage = Pick<Board, "title" | "back" | "progress"> & {
  keys: readonly BoardKey[];
};

const stepKey = (step: Step, key: Omit<BoardKey, "id">): BoardKey => ({
  id: stepKeyId(step),
  ...key,
});

const backTo = (step: Step): BoardKey => stepKey(step, { name: "Back" });

const HOME: readonly BoardKey[] = [
  stepKey("people", {
    name: "People",
    note: "Ranked, or a friend",
    picture: "people",
  }),
  stepKey("bots", {
    name: "Bots",
    note: "At three levels",
    picture: "bots",
  }),
  stepKey("drills", {
    name: "Playground",
    note: "Nobody shoots back",
    picture: "playground",
  }),
];

const PEOPLE: readonly BoardKey[] = [
  stepKey("queue", {
    name: "Ranked fight",
    note: "Whoever is looking too",
    picture: "ranked",
  }),
  stepKey("host", {
    name: "Invite a friend",
    note: "You get a code to send",
    picture: "invite",
  }),
  {
    id: JOIN,
    name: "Join a friend",
    note: "With the code they sent",
    picture: "join",
  },
];

const BOTS: readonly BoardKey[] = [
  stepKey("rookie", {
    name: "Rookie",
    note: "Turns gently, seldom shoots",
    picture: "rookie",
  }),
  stepKey("veteran", {
    name: "Veteran",
    note: "Turns hard, shoots often",
    picture: "veteran",
  }),
  stepKey("ace", {
    name: "Ace",
    note: "All that a jet can do",
    picture: "ace",
  }),
];

const DRILLS: readonly BoardKey[] = [
  askKey(
    { type: "playground", drill: "free" },
    { name: "Free flight", note: "The island to yourself", picture: "free" },
  ),
  askKey(
    { type: "playground", drill: "drones" },
    { name: "Target drones", note: "They never dodge", picture: "drones" },
  ),
  askKey(
    { type: "playground", drill: "bandit" },
    { name: "Dodging bandit", note: "It turns and flares", picture: "bandit" },
  ),
];

const wishAgainst = (opponent: Opponent) =>
  opponent === "queue" || opponent === "host"
    ? ({ type: opponent } as const)
    : ({ type: "train", skill: opponent } as const);

/** The last question, whose answer starts the fight. */
const battleKeys = (opponent: Opponent): readonly BoardKey[] => {
  const wish = wishAgainst(opponent);

  return [
    askKey(
      { ...wish, battle: "dogfight" },
      {
        name: "Dogfight",
        note: "Close in, and you see each other",
        picture: "dogfight",
      },
    ),
    askKey(
      { ...wish, battle: "bvr" },
      {
        name: "BVR",
        note: "80 km apart, by radar and missile",
        picture: "bvr",
      },
    ),
  ];
};

const BATTLE_TITLES: Readonly<Record<Opponent, string>> = {
  queue: "Ranked: which battle?",
  host: "With a friend: which battle?",
  rookie: "Rookie bot: which battle?",
  veteran: "Veteran bot: which battle?",
  ace: "Ace bot: which battle?",
};

/** One question at a time, each with a few large answers. */
export const readStep = (step: Step): StepPage => {
  if (isOpponent(step)) {
    const isAgainstPeople = step === "queue" || step === "host";

    return {
      title: BATTLE_TITLES[step],
      back: backTo(isAgainstPeople ? "people" : "bots"),
      progress: { at: 3, count: 3 },
      keys: battleKeys(step),
    };
  }
  if (step === "home") {
    return {
      title: "Who do you fly against?",
      back: null,
      progress: { at: 1, count: 3 },
      keys: HOME,
    };
  }

  const back = backTo("home");

  return {
    people: {
      title: "How do you meet them?",
      back,
      progress: { at: 2, count: 3 },
      keys: PEOPLE,
    },
    bots: {
      title: "How good is the bot?",
      back,
      progress: { at: 2, count: 3 },
      keys: BOTS,
    },
    drills: {
      title: "What do you practise?",
      back,
      progress: { at: 2, count: 2 },
      keys: DRILLS,
    },
  }[step];
};

/** What is shown until the server has heard what was asked for. */
export const CALLING = {
  title: "Calling the server",
  hero: { picture: "search" satisfies PictureName, text: "One moment" },
  lines: ["Your fight is asked for once it answers."],
  groups: [
    {
      columns: 1,
      keys: [{ id: CANCEL, name: "Cancel", spoken: "Stop looking" }],
    },
  ],
} as const;

export type LobbyTab = {
  page: "flights" | "pilots" | "keys" | "setup" | "about";
  name: string;
  spoken: string;
};

export const KEYS_TAB: LobbyTab = {
  page: "keys",
  name: "Controls",
  spoken: "Controls and keys",
};
export const SETUP_TAB: LobbyTab = {
  page: "setup",
  name: "Setup",
  spoken: "Sound, screen, mouse and notifications",
};

/** All that is not a fight, under the first question. */
export const LOBBY_TABS: readonly LobbyTab[] = [
  { page: "flights", name: "Flights", spoken: "Your flights" },
  { page: "pilots", name: "Pilots", spoken: "Best pilots" },
  KEYS_TAB,
  SETUP_TAB,
  { page: "about", name: "About", spoken: "About the dogfight" },
];

export const tabKeyOf = ({ page, name, spoken }: LobbyTab): BoardKey => ({
  id: `tab-${page}`,
  name,
  spoken,
});
