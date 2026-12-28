import type { Dogfight } from "../../combat/Dogfight";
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

const watchKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const { flown } = useBoard.getState();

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
export const readDebrief: ReadPage = ({ dogfight }) => {
  const state = useDogfight.getState();
  const { result, lastWish, mode } = state;
  const isAlone = isPlayground(state);
  const { flown } = useBoard.getState();
  const { failed } = useFlightReplay.getState();
  const back: LiveKey = {
    id: "back",
    name: "Back",
    press: () => dogfight.returnToLobby(),
  };

  if (!result) return { groups: [{ columns: 1, keys: [back] }] };

  const { score, rating } = result;
  const { downed } = dogfight.combat;
  const isUnranked = lastWish?.type === "queue" && mode === "friendly";

  return {
    title: isAlone ? PLAYGROUND_TITLE : TITLES[score],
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
      { columns: 2, keys: [...watchKeys(dogfight), back] },
    ],
  };
};
