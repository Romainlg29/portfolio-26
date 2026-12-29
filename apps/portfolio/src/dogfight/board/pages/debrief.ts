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
import type { Side } from "../../net/messages";
import type { LiveKey, ReadPage } from "../liveBoard";
import { isInVr } from "../../vr/useVr";
import { useBoard } from "../useBoard";
import { readDayDebrief } from "./daily";
import { readLessonDebrief } from "./lesson";
import { readStandings } from "./standings";
import { CANNOT_SHOW, watchKey } from "./flights";

/** Each by a code that is then used up. */
const ONCE: ReadonlySet<Wish["type"]> = new Set(["join", "host", "watch"]);

/** The same again, but for one with a friend: its code is used up. */
const againKeys = (
  dogfight: Dogfight,
  wish: Wish | null,
  isAlone: boolean,
): readonly LiveKey[] =>
  wish === null || ONCE.has(wish.type)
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

/** Back to a fight that goes on without the visitor, to see how it ends. */
const watchLiveKeys = (
  dogfight: Dogfight,
  code: string | undefined,
): readonly LiveKey[] =>
  code === undefined
    ? []
    : [
        {
          id: "watch-live",
          name: "Watch live",
          spoken: "Watch the others fight on",
          press: () =>
            dogfight.boot.leave(() => {
              dogfight.returnToLobby();
              dogfight.ask({ type: "watch", code });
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

/** A clip is cut and shared on the page itself. */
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
    ...(hasKill && canFilm() && !isInVr()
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

/** What there is to see from outside. Of a fight that is on nothing is kept yet. */
const readOutside = (
  dogfight: Dogfight,
  code: string | undefined,
): readonly LiveKey[] => {
  if (code !== undefined) return watchLiveKeys(dogfight, code);

  // One who only watched has not flown it
  return useDogfight.getState().watching === null ? watchKeys(dogfight) : [];
};

/** The jet that the visitor flew, or null for one who only watched. */
const ownSide = ({ combat }: Dogfight): Side | null =>
  useDogfight.getState().watching === null ? combat.side : null;

const backKey = (dogfight: Dogfight, name: string): LiveKey => ({
  id: "back",
  name,
  press: () => dogfight.boot.leave(() => dogfight.returnToLobby()),
});

/** How a lesson or a fight went, and what to do next. */
export const readDebrief: ReadPage = (context) => {
  const { dogfight } = context;

  return (
    readLessonDebrief(dogfight, [
      ...watchKeys(dogfight),
      backKey(dogfight, "School"),
    ]) ??
    readDayDebrief(dogfight, [
      ...watchKeys(dogfight),
      backKey(dogfight, "Back"),
    ]) ??
    readFightDebrief(context)
  );
};

const readFightDebrief: ReadPage = ({ dogfight }) => {
  const state = useDogfight.getState();
  const { result, lastWish, mode } = state;
  const isAlone = isPlayground(state);
  const flown = readFlown(dogfight);
  const { failed } = useFlightReplay.getState();
  const back = backKey(dogfight, "Menu");

  if (!result) {
    return { title: "After the fight", groups: [{ columns: 1, keys: [back] }] };
  }

  if (dogfight.combat.isAmongMany) {
    return readStandings(result, ownSide(dogfight), [
      ...againKeys(dogfight, lastWish, isAlone),
      ...readOutside(dogfight, result.goesOn),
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
      { columns: 2, keys: [...watchKeys(dogfight), back] },
    ],
  };
};
