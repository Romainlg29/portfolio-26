import type { Dogfight } from "../../combat/Dogfight";
import type { ListedFlight } from "../../flights/flight";
import { isPlayground, useDogfight, type Wish } from "../../combat/useDogfight";
import {
  describeDowned,
  describeEnding,
  PLAYGROUND_TITLE,
  TITLES,
} from "../../menu/endings";
import { useFlightReplay } from "../../replay/useFlightReplay";
import type { LiveKey, ReadPage } from "../liveBoard";
import { useBoard } from "../useBoard";
import { CANNOT_SHOW, watchKey } from "./flights";

/** The same again, but for one with a friend: its code is used up. */
const againKeys = (
  dogfight: Dogfight,
  wish: Wish | null,
  isAlone: boolean,
): readonly LiveKey[] =>
  wish === null || wish.type === "join" || wish.type === "host"
    ? []
    : [
        {
          id: "again",
          name: isAlone ? "Fly again" : "Fight again",
          isMain: true,
          press: () => {
            dogfight.returnToLobby();
            dogfight.ask(wish);
          },
        },
      ];

/** The recording of what has just ended. A trained fight is kept here. */
const readFlown = ({ flights }: Dogfight): ListedFlight | null =>
  useDogfight.getState().mode === "training"
    ? flights.last
    : useBoard.getState().flown;

const watchKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const flown = readFlown(dogfight);

  if (!flown) return [];

  const { isLoading, press } = watchKey(dogfight, flown);

  return [
    {
      id: "watch-flown",
      name: isLoading ? "Loading" : "Watch the whole flight",
      press,
    },
  ];
};

/** How a fight went, and what to do next. */
export const readDebrief: ReadPage = ({ dogfight, isWorn }) => {
  const state = useDogfight.getState();
  const { result, lastWish, mode } = state;
  const isAlone = isPlayground(state);
  const flown = readFlown(dogfight);
  const { failed } = useFlightReplay.getState();
  const back: LiveKey = {
    id: "back",
    name: "Back to the menu",
    press: () => dogfight.returnToLobby(),
  };

  if (!result) {
    return { title: "After the fight", groups: [{ columns: 1, keys: [back] }] };
  }

  const { score, rating } = result;
  const { downed } = dogfight.combat;
  const isUnranked = lastWish?.type === "queue" && mode === "friendly";

  return {
    title: "After the fight",
    hero: {
      picture: isAlone ? "playground" : score,
      text: isAlone ? PLAYGROUND_TITLE : TITLES[score],
    },
    lines: [
      describeEnding(result, isAlone),
      ...(isAlone && downed > 0 ? [describeDowned(downed)] : []),
      ...(rating
        ? [
            `Your rating went from ${Math.round(rating.before)} to ${Math.round(rating.after)}.`,
          ]
        : []),
      ...(isUnranked
        ? [
            "Only a few fights a day count between the same two pilots, or on one network. This one was past that, so no rating changed.",
          ]
        : []),
    ],
    alert: flown?.key === failed ? CANNOT_SHOW : null,
    groups: [
      { columns: 1, keys: againKeys(dogfight, lastWish, isAlone) },
      { columns: 2, keys: [...(isWorn ? [] : watchKeys(dogfight)), back] },
    ],
  };
};
