import type { Wish } from "@/dogfight/combat/useDogfight";
import type { Board, BoardKey, PictureName } from "./board";
import {
  hasSky,
  type PlainWish,
  readWish,
  type WishUnderSky,
  writeWish,
} from "./protocol";
import {
  isOpponent,
  isSkyStep,
  type Opponent,
  type SkyStep,
  skyStepOf,
  type Step,
  stepKeyId,
  wishUnder,
} from "./useStep";

const ASK = "ask-";
/** Takes back what is waited for. */
export const CANCEL = "cancel";
/** Where the code of an invitation is typed. */
export const JOIN = "join";
/** Where fights among many are met for. */
export const ROOMS = "rooms";

/** The wish that a key asks for, or null for one that asks for none. */
export const wishOn = (id: string): Wish | null =>
  id.startsWith(ASK) ? readWish(id.slice(ASK.length)) : null;

/** A key that asks for a fight. */
export const askKey = (
  wish: PlainWish,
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

/** Asks for the sky next, or for the fight where that is not the visitor's to say. */
const nextKey = (wish: PlainWish, key: Omit<BoardKey, "id">): BoardKey =>
  hasSky(wish) ? stepKey(skyStepOf(wish), key) : askKey(wish, key);

const HOME: readonly BoardKey[] = [
  stepKey("people", {
    name: "People",
    note: "One, or up to seven",
    picture: "people",
  }),
  stepKey("bots", {
    name: "Bots",
    note: "Three levels, and an AI",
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
    note: "For a place",
    picture: "ranked",
  }),
  {
    id: ROOMS,
    name: "Rooms",
    note: "Up to eight jets",
    picture: "rooms",
  },
  stepKey("host", {
    name: "Invite a friend",
    note: "Get a code",
    picture: "invite",
  }),
  {
    id: JOIN,
    name: "Join a friend",
    note: "Type their code",
    picture: "join",
  },
];

const BOTS: readonly BoardKey[] = [
  stepKey("rookie", {
    name: "Rookie",
    note: "Turns gently",
    picture: "rookie",
  }),
  stepKey("veteran", {
    name: "Veteran",
    note: "Turns hard",
    picture: "veteran",
  }),
  stepKey("ace", {
    name: "Ace",
    note: "No mercy",
    picture: "ace",
  }),
  stepKey("ai", {
    name: "AI",
    note: "Taught itself",
    picture: "ai",
  }),
];

const DRILLS: readonly BoardKey[] = [
  nextKey(
    { type: "playground", drill: "free" },
    { name: "Free flight", note: "All alone", picture: "free" },
  ),
  nextKey(
    { type: "playground", drill: "drones" },
    { name: "Target drones", note: "They never dodge", picture: "drones" },
  ),
  nextKey(
    { type: "playground", drill: "bandit" },
    { name: "Dodging bandit", note: "Turns and flares", picture: "bandit" },
  ),
];

const wishAgainst = (opponent: Opponent) =>
  opponent === "queue" || opponent === "host"
    ? ({ type: opponent } as const)
    : ({ type: "train", skill: opponent } as const);

/** From how far off. For a ranked fight it is the last question. */
const battleKeys = (opponent: Opponent): readonly BoardKey[] => {
  const wish = wishAgainst(opponent);

  return [
    nextKey(
      { ...wish, battle: "dogfight" },
      {
        name: "Dogfight",
        note: "Close in",
        picture: "dogfight",
      },
    ),
    nextKey(
      { ...wish, battle: "bvr" },
      {
        name: "BVR",
        note: "80 km apart",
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
  ai: "AI bot: which battle?",
};

/** The last question, whose answer starts the fight. */
const skyKeys = (wish: WishUnderSky): readonly BoardKey[] => [
  askKey(
    { ...wish, sky: "day" },
    { name: "Clear day", note: "You see far", picture: "day" },
  ),
  askKey(
    { ...wish, sky: "night" },
    { name: "Night", note: "Eyes fail, heat shows", picture: "night" },
  ),
  askKey(
    { ...wish, sky: "storm" },
    { name: "Storm", note: "Clouds hide heat", picture: "storm" },
  ),
  askKey(
    { ...wish, sky: "nightStorm" },
    { name: "Stormy night", note: "By radar alone", picture: "nightStorm" },
  ),
];

/** The question before the one about the sky. */
const beforeSky = (wish: WishUnderSky): Step => {
  if (wish.type === "playground") return "drills";

  return wish.type === "host" ? "host" : wish.skill;
};

const readSkyStep = (step: SkyStep): StepPage => {
  const wish = wishUnder(step);

  // A step that is none leads back to the first
  if (!wish) return readStep("home");

  const count = wish.type === "playground" ? 3 : 4;

  return {
    title: "Under what sky?",
    back: backTo(beforeSky(wish)),
    progress: { at: count, count },
    keys: skyKeys(wish),
  };
};

/** One question at a time, each with a few large answers. */
export const readStep = (step: Step): StepPage => {
  if (isSkyStep(step)) return readSkyStep(step);
  if (isOpponent(step)) {
    const isAgainstPeople = step === "queue" || step === "host";

    return {
      title: BATTLE_TITLES[step],
      back: backTo(isAgainstPeople ? "people" : "bots"),
      progress: { at: 3, count: step === "queue" ? 3 : 4 },
      keys: battleKeys(step),
    };
  }
  if (step === "home") {
    return {
      title: "Who do you fly against?",
      back: null,
      progress: { at: 1, count: 4 },
      keys: HOME,
    };
  }

  const back = backTo("home");

  return {
    people: {
      title: "How do you meet them?",
      back,
      progress: { at: 2, count: 4 },
      keys: PEOPLE,
    },
    bots: {
      title: "How good is the bot?",
      back,
      progress: { at: 2, count: 4 },
      keys: BOTS,
    },
    drills: {
      title: "What do you practise?",
      back,
      progress: { at: 2, count: 3 },
      keys: DRILLS,
    },
  }[step];
};

/** What is shown until the server has heard what was asked for. */
export const CALLING = {
  title: "Calling the server",
  hero: { picture: "search" satisfies PictureName, text: "One moment" },
  lines: [],
  groups: [
    {
      columns: 1,
      keys: [{ id: CANCEL, name: "Cancel", spoken: "Stop looking" }],
    },
  ],
} as const;

/** What is read in the dark, until the visor is on. */
export const LEAVING = {
  title: "Helmet on",
  hero: { picture: "headset" satisfies PictureName, text: "Visor down" },
} as const;

export type LobbyTab = {
  page: "flights" | "pilots" | "keys" | "setup";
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
];

export const tabKeyOf = ({ page, name, spoken }: LobbyTab): BoardKey => ({
  id: `tab-${page}`,
  name,
  spoken,
});
