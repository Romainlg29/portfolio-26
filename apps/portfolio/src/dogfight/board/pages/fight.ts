import { askGroups, CANCEL, peopleKeys } from "@/deck/askGroups";
import { needsHomeScreen } from "@/shell/fullscreen";
import { isHeadset } from "@/quality/isHeadset";
import type { Dogfight } from "../../combat/Dogfight";
import { battleOf, useDogfight } from "../../combat/useDogfight";
import { useEmbed } from "../../embed/useEmbed";
import { ABOUT_BVR, LONG_WAIT_SECONDS, REFUSALS } from "../../menu/lobbyWords";
import { useBattle } from "../../menu/useBattle";
import { useVr } from "../../vr/useVr";
import type { LiveKey, ReadPage } from "../liveBoard";
import { openPage } from "../useBoard";

const isWaiting = (): boolean => {
  const { queue, inviteCode } = useDogfight.getState();

  return (
    queue !== null || inviteCode !== null || useEmbed.getState().held !== null
  );
};

/** What is waited for, or who the visitor is where there is room for it. */
const statusLine = (isCompact: boolean): string | null => {
  const { isOnline, queue, inviteCode, pilot } = useDogfight.getState();

  if (useEmbed.getState().held !== null) {
    return "Calling the server: your fight is asked for once it answers.";
  }
  if (inviteCode !== null) return `Your friend joins with ${inviteCode}`;
  if (queue) {
    return `Looking for an opponent for ${queue.seconds} s. Train meanwhile: the fight comes to you.`;
  }
  if (isOnline === false) {
    return "Calling the server for fights against people.";
  }
  if (isCompact) return null;
  if (!pilot) return "One jet against another, with what you hung on yours.";

  const { callsign, rating, wins, draws, losses } = pilot;

  return `You fly as ${callsign}, rated ${Math.round(rating)}: ${wins} won, ${draws} drawn, ${losses} lost.`;
};

/** A fight with a bot, until somebody comes: that one goes first then. */
const fillIn = (dogfight: Dogfight): readonly LiveKey[] => {
  const state = useDogfight.getState();

  if ((state.queue?.seconds ?? 0) < LONG_WAIT_SECONDS) return [];

  return [
    {
      id: "fill-in",
      name: "Fight a bot meanwhile",
      isMain: true,
      press: () =>
        dogfight.ask({
          type: "train",
          skill: "veteran",
          // It is the battle that is waited for
          battle: battleOf(state),
        }),
    },
  ];
};

const readPeople = (dogfight: Dogfight): readonly LiveKey[] => {
  const { isOnline } = useDogfight.getState();

  if (isWaiting()) {
    return [
      ...fillIn(dogfight),
      { id: CANCEL, name: "Cancel", spoken: "Stop looking" },
    ];
  }
  if (isOnline !== true) return [];

  return [
    ...peopleKeys(useBattle.getState().battle),
    {
      id: "join",
      name: "Join by a code",
      press: () => openPage("join"),
    },
  ];
};

/** On a headset only: takes its wearer into the cockpit. */
export const headsetKeys = (): readonly LiveKey[] => {
  const { enter, isOpen } = useVr.getState();

  return isHeadset() && enter && !isOpen
    ? [
        {
          id: "enter-vr",
          name: "Fly in VR",
          isMain: true,
          press: () => void enter(),
        },
      ]
    : [];
};

const readAlert = (): string | null => {
  const { refusal } = useDogfight.getState();

  if (refusal) return REFUSALS[refusal];

  return useVr.getState().hasFailed
    ? "VR did not start. Reload the page to try again."
    : null;
};

/** Every fight there is, over what is waited for. */
export const readFight: ReadPage = ({ dogfight, isCompact }) => {
  const { battle } = useBattle.getState();
  const status = statusLine(isCompact);

  return {
    lines: [
      ...(status === null ? [] : [status]),
      ...(battle === "bvr" && !isCompact && !isWaiting() ? [ABOUT_BVR] : []),
      ...(needsHomeScreen() && !isWaiting()
        ? ["Add this page to your Home Screen to hide the browser bars."]
        : []),
    ],
    alert: readAlert(),
    groups: [
      { columns: 1, keys: headsetKeys() },
      ...askGroups({ battle, people: readPeople(dogfight) }),
    ],
  };
};
