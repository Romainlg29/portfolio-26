import type { Dogfight } from "../../combat/Dogfight";
import type { ListedFlight } from "../../flights/flight";
import { isPlayground, useDogfight, type Wish } from "../../combat/useDogfight";
import {
  describeDowned,
  describeEnding,
  PLAYGROUND_TITLE,
  TITLES,
} from "../../menu/endings";
import { filmEnd } from "../../clips/filmClip";
import { canFilm } from "../../clips/useClip";
import { isKill } from "../../combat/fallenOf";
import { useFlightReplay } from "../../replay/useFlightReplay";
import type { LiveKey, ReadPage } from "../liveBoard";
import { useBoard } from "../useBoard";
import { readStandings } from "./standings";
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
          press: () =>
            dogfight.boot.leave(() => {
              dogfight.returnToLobby();
              dogfight.ask(wish);
            }),
        },
      ];

/** The recording of what has just ended. A trained fight is kept here. */
const readFlown = ({ flights }: Dogfight): ListedFlight | null =>
  useDogfight.getState().mode === "training"
    ? flights.last
    : useBoard.getState().flown;

const hasSomeoneLost = ({ combat }: Dogfight): boolean => {
  const state = useDogfight.getState();
  const { result } = state;

  if (isPlayground(state)) return combat.downed > 0;
  if (combat.isAmongMany) {
    return result?.standings?.some(({ fallen }) => fallen !== null) ?? false;
  }

  return result !== null && isKill(result);
};

const watchKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const flown = readFlown(dogfight);

  if (!flown) return [];

  const { isLoading, press } = watchKey(dogfight, flown);
  const hasKill = hasSomeoneLost(dogfight);

  return [
    {
      id: "watch-flown",
      name: isLoading ? "Loading" : "Watch it again",
      press,
    },
    ...(hasKill && canFilm()
      ? [
          {
            id: "share-clip",
            name: "Share a clip",
            press: () => void filmEnd(dogfight, flown),
          },
        ]
      : []),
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
    name: "Menu",
    press: () => dogfight.boot.leave(() => dogfight.returnToLobby()),
  };

  if (!result) {
    return { title: "After the fight", groups: [{ columns: 1, keys: [back] }] };
  }

  if (dogfight.combat.isAmongMany) {
    return readStandings(result, dogfight.combat.side, [
      ...againKeys(dogfight, lastWish, isAlone),
      ...(isWorn ? [] : watchKeys(dogfight)),
      back,
    ]);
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
            `Rating ${Math.round(rating.before)}, now ${Math.round(rating.after)}.`,
          ]
        : []),
      ...(isUnranked
        ? [
            "Unrated: too many fights today between the same two pilots or on one network.",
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
