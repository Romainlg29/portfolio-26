import type { Dogfight } from "../combat/Dogfight";
import { battleOf, isPlayground, useDogfight } from "../combat/useDogfight";
import { toggleHelmet, useHelmet } from "../hud/useHelmet";
import {
  describeDowned,
  ENDINGS,
  PLAYGROUND_TITLE,
  TITLES,
} from "../menu/endings";
import {
  DRILLS,
  LONG_WAIT_SECONDS,
  REFUSALS,
  SKILLS,
} from "../menu/lobbyWords";
import { useBattle } from "../menu/useBattle";

/** Something to be pressed on the menu. */
export type MenuKey = {
  readonly name: string;
  readonly press: () => void;
  readonly isMain?: boolean;
};

/** What the menu in the cockpit shows. */
export type MenuPage = {
  readonly title: string;
  readonly lines: readonly string[];
  /** Row by row */
  readonly keys: readonly (readonly MenuKey[])[];
  readonly foot: string;
};

type HeadsetMenu = {
  framesPerSecond: number;
  center: () => void;
  leave: () => void;
};

/** Said wherever there is time to read it. */
const CONTROLS = [
  "Right stick: pitch and roll. Left stick: throttle, rudder",
  "Right trigger: gun. X: flares, held: chaff",
  "A: missile, held: watch it. Touch its picture to put it away",
  "Y: menu, held: radar. B: other missile, held: see through",
  "Or squeeze the grips and hold stick and throttle",
] as const;

/** Over a fight there is room for all of them. */
const ALL_CONTROLS = [
  ...CONTROLS,
  "Right stick pressed: centre the view, held: night view",
  "Left stick pressed: angle limiter, held: helmet marks",
  "Touch a switch or a screen of the cockpit, pull the trigger",
  "Red guards and the handle: hold the left trigger on them",
  "Lever back at idle: air brake",
] as const;

const readWait = (dogfight: Dogfight): MenuPage | null => {
  const { queue, inviteCode } = useDogfight.getState();

  if (!queue && inviteCode === null) return null;

  const seconds = queue?.seconds ?? 0;
  const fight: MenuKey = {
    name: "Fight a bot meanwhile",
    isMain: true,
    press: () =>
      dogfight.ask({
        type: "train",
        skill: "veteran",
        battle: battleOf(useDogfight.getState()),
      }),
  };

  return {
    title: "Dogfight",
    lines: [
      inviteCode === null
        ? `Looking for an opponent for ${seconds} s`
        : `Your friend joins with the code ${inviteCode}`,
      ...CONTROLS,
    ],
    keys: [
      ...(seconds >= LONG_WAIT_SECONDS ? [[fight]] : []),
      [{ name: "Cancel", press: () => dogfight.cancel() }],
    ],
    foot: "",
  };
};

const readLobby = (dogfight: Dogfight): MenuPage => {
  const { isOnline, refusal } = useDogfight.getState();
  const { battle } = useBattle.getState();
  const ranked: MenuKey = {
    name: "Ranked fight",
    isMain: true,
    press: () => dogfight.ask({ type: "queue", battle }),
  };

  return {
    title: "Dogfight",
    lines: [
      ...(refusal ? [REFUSALS[refusal]] : []),
      // It is chosen on the page, which is not seen from here
      ...(battle === "bvr" ? ["Fights and training are BVR"] : []),
      ...CONTROLS,
    ],
    keys: [
      ...(isOnline === true ? [[ranked]] : []),
      DRILLS.map(({ drill, name }) => ({
        name,
        press: () => dogfight.ask({ type: "playground", drill }),
      })),
      SKILLS.map(({ skill, name }) => ({
        name,
        press: () => dogfight.ask({ type: "train", skill, battle }),
      })),
    ],
    foot: "",
  };
};

/** The views of the helmet. */
const helmetKeys = (): readonly MenuKey[] => {
  const { isSeeThrough, isNightView, isMarking } = useHelmet.getState();

  return [
    {
      name: isSeeThrough ? "See through: on" : "See through: off",
      press: () => toggleHelmet("seeThrough"),
    },
    {
      name: isNightView ? "Night view: on" : "Night view: off",
      press: () => toggleHelmet("nightView"),
    },
    {
      name: isMarking ? "Marks: on" : "Marks: off",
      press: () => toggleHelmet("helmetMarks"),
    },
  ];
};

const readPause = (dogfight: Dogfight): MenuPage => ({
  title:
    useDogfight.getState().mode === "training" ? "Paused" : "The fight goes on",
  lines: ALL_CONTROLS,
  keys: [
    [
      { name: "Go on", isMain: true, press: () => dogfight.goOn() },
      {
        name: isPlayground(useDogfight.getState()) ? "Stop flying" : "Give up",
        press: () => dogfight.leaveFight(),
      },
    ],
    helmetKeys(),
  ],
  foot: "",
});

const readDebrief = (dogfight: Dogfight): MenuPage => {
  const { result, lastWish } = useDogfight.getState();
  const isAlone = isPlayground(useDogfight.getState());
  const isInvited = lastWish?.type === "join" || lastWish?.type === "host";
  const back: MenuKey = {
    name: "Back",
    press: () => dogfight.returnToLobby(),
  };

  if (!result) {
    return { title: "Dogfight", lines: [], keys: [[back]], foot: "" };
  }

  const { score, ending, rating } = result;
  const again: MenuKey = {
    name: isAlone ? "Fly again" : "Fight again",
    isMain: true,
    press: () => {
      dogfight.returnToLobby();
      if (lastWish) dogfight.ask(lastWish);
    },
  };

  return {
    title: isAlone ? PLAYGROUND_TITLE : TITLES[score],
    lines: [
      isAlone && ending === "forfeited"
        ? "You stopped flying."
        : ENDINGS[ending][score],
      ...(isAlone && dogfight.combat.downed > 0
        ? [describeDowned(dogfight.combat.downed)]
        : []),
      ...(rating
        ? [
            `Your rating went from ${Math.round(rating.before)} to ${Math.round(rating.after)}`,
          ]
        : []),
    ],
    keys: [isInvited ? [back] : [again, back]],
    foot: "",
  };
};

const readStage = (dogfight: Dogfight): MenuPage => {
  const { stage } = useDogfight.getState();

  if (stage === "debrief") return readDebrief(dogfight);
  if (stage === "fight") return readPause(dogfight);

  return readWait(dogfight) ?? readLobby(dogfight);
};

/** The menu as it is to be now, by where the visitor is. */
export const readPage = (
  dogfight: Dogfight,
  { framesPerSecond, center, leave }: HeadsetMenu,
): MenuPage => {
  const page = readStage(dogfight);

  return {
    ...page,
    keys: [
      ...page.keys,
      [
        { name: "Centre the view", press: center },
        { name: "Leave VR", press: leave },
      ],
    ],
    foot: `${framesPerSecond} frames a second`,
  };
};
