import type { BoardKey, PictureName } from "./board";
import { hasSky, type PlainWish, type WishUnderSky } from "./protocol";
import { bestOf, streakOn, todayIs } from "./useDaily";
import { readSchool } from "./schoolSteps";
import { askKey, backTo, stepKey, type StepPage } from "./stepKeys";
import { readLocker } from "./lockerSteps";
import {
  isLockerStep,
  isOpponent,
  isSchoolStep,
  isSkyStep,
  type Opponent,
  type SkyStep,
  skyStepOf,
  type Step,
  wishUnder,
} from "./useStep";

/** Takes back what is waited for. */
export const CANCEL = "cancel";
/** Where the code of an invitation is typed. */
export const JOIN = "join";
/** Where fights among many are met for. */
export const ROOMS = "rooms";

/** What is the same for everybody today. */
export const DAILY = "daily";

/** Asks for the sky next, or for the fight where that is not the visitor's to say. */
const nextKey = (wish: PlainWish, key: Omit<BoardKey, "id">): BoardKey =>
  hasSky(wish) ? stepKey(skyStepOf(wish), key) : askKey(wish, key);

/** What there is to gain or to lose today. */
const describeDay = (): string => {
  const today = todayIs();
  const streak = streakOn(today);

  if (streak === 0) return "New each day";
  if (bestOf(today) === null) return `Keep ${streak} in a row`;

  return `${streak} in a row`;
};

const homeKeys = (): readonly BoardKey[] => [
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
  stepKey("school", {
    name: "School",
    note: "Learn to dogfight",
    picture: "school",
  }),
  stepKey("drills", {
    name: "Playground",
    note: "Nobody shoots back",
    picture: "playground",
  }),
  {
    id: DAILY,
    name: "Daily",
    spoken: "Daily challenge",
    note: describeDay(),
    picture: "daily",
  },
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
    nextKey(
      { ...wish, battle: "guns" },
      {
        name: "Guns only",
        note: "No missiles",
        picture: "guns",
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
  if (isSchoolStep(step)) return readSchool(step);
  if (isLockerStep(step)) return readLocker(step);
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
      keys: homeKeys(),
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
  page: "account" | "flights" | "pilots" | "keys" | "setup";
  name: string;
  spoken: string;
};

export const ACCOUNT_TAB: LobbyTab = {
  page: "account",
  name: "Account",
  spoken: "Your account",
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
  ACCOUNT_TAB,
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
