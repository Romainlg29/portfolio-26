import type { BoardKey } from "@/deck/board";
import {
  CALLING,
  CANCEL,
  DAILY,
  JOIN,
  readStep,
  ROOMS,
} from "@/deck/fightSteps";
import { askKey } from "@/deck/stepKeys";
import { stepKeyId, useStep } from "@/deck/useStep";
import { isHeadset } from "@/quality/isHeadset";
import { needsHomeScreen } from "@/shell/fullscreen";
import { battleOf, useDogfight } from "../../combat/useDogfight";
import { isEmbedded, useEmbed } from "../../embed/useEmbed";
import { describeRefusal, LONG_WAIT_SECONDS } from "../../menu/lobbyWords";
import { serverAddress } from "../../serverAddress";
import { useVr } from "../../vr/useVr";
import type { BoardContext, LiveKey, LivePage, ReadPage } from "../liveBoard";
import { openPage } from "../useBoard";
import { readRoom } from "./rooms";

const TO_PEOPLE = stepKeyId("people");

/** What can be flown until somebody comes: that fight goes first then. */
const meanwhileKeys = (): readonly BoardKey[] => {
  const state = useDogfight.getState();

  return [
    askKey(
      // It is the battle that is waited for
      { type: "train", skill: "veteran", battle: battleOf(state) },
      {
        name: "Fight a bot",
        isMain: (state.queue?.seconds ?? 0) >= LONG_WAIT_SECONDS,
      },
    ),
    askKey({ type: "playground", drill: "free" }, { name: "Fly freely" }),
    { id: CANCEL, name: "Cancel", spoken: "Stop looking" },
  ];
};

const describeWait = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${`${Math.floor(seconds) % 60}`.padStart(2, "0")}`;

/** Somebody is waited for: nothing else is asked then. */
const readWaiting = (context: BoardContext): LivePage | null => {
  const { queue, inviteCode, room } = useDogfight.getState();

  if (room) return readRoom(context, room);

  if (inviteCode !== null) {
    return {
      title: "Waiting for your friend",
      hero: { picture: "invite", text: [...inviteCode].join(" ") },
      lines: ["Send them this code."],
      groups: [{ columns: 3, keys: meanwhileKeys() }],
    };
  }
  if (queue) {
    return {
      title: "Looking for an opponent",
      hero: { picture: "search", text: describeWait(queue.seconds) },
      lines: ["Fly meanwhile: the fight comes to you."],
      groups: [{ columns: 3, keys: meanwhileKeys() }],
    };
  }

  return useEmbed.getState().held === null ? null : CALLING;
};

/** On a headset only: takes its wearer into the cockpit. */
export const headsetKeys = (): readonly LiveKey[] => {
  const { enter, isOpen, isPreparing } = useVr.getState();

  if (isPreparing) {
    return [
      {
        id: "vr-ready",
        name: "Fly in VR",
        note: "Getting ready…",
        picture: "headset",
      },
    ];
  }

  return isHeadset() && enter && !isOpen
    ? [
        {
          id: "enter-vr",
          name: "Fly in VR",
          note: "In this cockpit",
          picture: "headset",
          isMain: true,
          press: () => void enter(),
        },
      ]
    : [];
};

const readAlert = (): string | null => {
  const { refusal, lastWish } = useDogfight.getState();

  if (refusal) return describeRefusal(refusal, lastWish);

  return useVr.getState().hasFailed
    ? "VR did not start. Reload the page to try again."
    : null;
};

/** Who the visitor is, over the first question. */
const readPilot = (): readonly string[] => {
  const { pilot } = useDogfight.getState();

  if (!pilot) return [];

  return [`${pilot.callsign}, rated ${Math.round(pilot.rating)}`];
};

const readLines = (isHome: boolean, isCompact: boolean): readonly string[] => [
  ...(isHome && !isCompact ? readPilot() : []),
  ...(isHome && needsHomeScreen()
    ? ["Add this page to your Home Screen to hide the browser bars."]
    : []),
];

/** Without a server there is nobody to be met. */
const isThere = ({ id }: BoardKey): boolean =>
  id !== TO_PEOPLE || serverAddress() !== null;

const withDeed = (key: BoardKey): LiveKey => {
  if (key.id === DAILY) return { ...key, press: () => openPage("daily") };
  if (key.id === JOIN) return { ...key, press: () => openPage("join") };
  if (key.id === ROOMS) return { ...key, press: () => openPage("rooms") };

  return key;
};

/** What is waited for, or the next question on the way to a fight. */
export const readFight: ReadPage = (context) => {
  const { isCompact } = context;
  const waiting = readWaiting(context);

  if (waiting) return { alert: readAlert(), ...waiting };

  const { step } = useStep.getState();
  const isHome = step === "home";
  const { keys: answers, ...page } = readStep(step);
  const keys = [
    // The hangar round this page has its own way into the headset
    ...(isHome && !isEmbedded ? headsetKeys() : []),
    ...answers.filter((key) => isThere(key)).map((key) => withDeed(key)),
  ];

  return {
    ...page,
    lines: page.lines ?? readLines(isHome, isCompact),
    alert: readAlert(),
    groups: [{ columns: keys.length, keys }],
  };
};
