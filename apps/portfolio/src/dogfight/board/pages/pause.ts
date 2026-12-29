import {
  flownDay,
  hasGoals,
  isBotFight,
  isPlayground,
  useDogfight,
} from "../../combat/useDogfight";
import { canBeShown, isLesson } from "@/deck/lessons";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { toggleHelmet, useHelmet } from "../../hud/useHelmet";
import type { Dogfight } from "../../combat/Dogfight";
import {
  type GhostChoice,
  nextGhost,
  toggleCoach,
  useAids,
} from "../../school/useAids";
import type { LiveKey, ReadPage } from "../liveBoard";
import { headsetKeys } from "./fight";

const helmetKey = (setting: HelmetSetting, name: string, isOn: boolean) => ({
  id: setting,
  name,
  value: isOn ? "On" : "Off",
  isOn,
  press: () => toggleHelmet(setting),
});

/** The helmet's views. On a page they have keys, and tiles beside the menu. */
const helmetKeys = (): readonly LiveKey[] => {
  const { isSeeThrough, isNightView, isThermalView, isMarking } =
    useHelmet.getState();

  return [
    helmetKey("seeThrough", "DAS view", isSeeThrough),
    helmetKey("nightView", "Night vision", isNightView),
    helmetKey("thermalView", "Thermal view", isThermalView),
    helmetKey("helmetMarks", "Symbology", isMarking),
  ];
};

const GHOST_NAMES: Readonly<Record<GhostChoice, string>> = {
  best: "Your best",
  instructor: "Instructor",
  off: "Nobody",
};

/** Who helps in a lesson: a ghost to race, and the instructor. */
const schoolKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const { ghost } = useAids.getState();
  const { school } = dogfight;
  const { run, instructor } = school;

  if (!run) return [];

  return [
    ...(isLesson(run.id) && canBeShown(run.id) && !instructor.isFlying
      ? [
          {
            id: "show-me",
            name: "Show me",
            value: "No stars",
            spoken: "Have the instructor fly on. It then brings no stars",
            press: () => {
              school.show();
              dogfight.goOn();
            },
          },
        ]
      : []),
    {
      id: "ghost",
      name: "Race",
      value: GHOST_NAMES[ghost],
      spoken: `The ghost that flies along: ${GHOST_NAMES[ghost]}`,
      isOn: ghost !== "off",
      press: nextGhost,
    },
  ];
};

/** Has the coach speak up in a fight against a bot, or not. */
const coachKeys = (): readonly LiveKey[] => {
  const { isCoached } = useAids.getState();

  return [
    {
      id: "coach",
      name: "Coach",
      value: isCoached ? "Gives hints" : "Silent",
      spoken: `Hints of the coach: ${isCoached ? "on" : "off"}`,
      isOn: isCoached,
      press: toggleCoach,
    },
  ];
};

const waitWords = (state: ReturnType<typeof useDogfight.getState>): string => {
  if (flownDay(state) !== null) return "The clock waits for you";

  return hasGoals(state)
    ? "The lesson waits for you"
    : "The fight waits for you";
};

/** Over a fight. Only training waits behind it. */
export const readPause: ReadPage = ({ dogfight, isCompact, isWorn }) => {
  const state = useDogfight.getState();
  const isTraining = state.mode === "training";
  const isWatching = state.watching !== null;
  const isRaced = hasGoals(state);
  const leaveWords = isPlayground(state) || isRaced ? "Stop flying" : "Give up";

  // Such a camera is not for one who wears it
  const toHeadset = isWatching ? [] : headsetKeys();

  return {
    lines: isCompact
      ? []
      : [`${isWorn ? "Y" : "Escape"} takes you back to the fight.`],
    groups: [
      {
        columns: toHeadset.length + 2,
        keys: [
          ...toHeadset,
          {
            id: "go-on",
            name: "Go on",
            note: isTraining ? waitWords(state) : "It goes on without you",
            picture: "goOn",
            isMain: true,
            press: () => dogfight.goOn(),
          },
          {
            id: "leave",
            name: isWatching ? "Stop watching" : leaveWords,
            note: "Back to the menu",
            picture: "leave",
            press: () => dogfight.leaveFight(),
          },
        ],
      },
      {
        label: flownDay(state) === null ? "School" : "Daily challenge",
        columns: 2,
        keys: isRaced ? schoolKeys(dogfight) : [],
      },
      {
        label: "School",
        columns: 2,
        keys: isBotFight(state) ? coachKeys() : [],
      },
      { label: "Helmet", columns: 4, keys: isWorn ? helmetKeys() : [] },
    ],
  };
};
