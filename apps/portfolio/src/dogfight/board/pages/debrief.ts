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
import { isShown, toggleShown, useSharing } from "../../gallery/useSharing";
import { useFlightReplay } from "../../replay/useFlightReplay";
import type { Ended, Side } from "../../net/messages";
import type { BoardContext, LiveKey, LivePage, ReadPage } from "../liveBoard";
import { isInVr } from "../../vr/useVr";
import { useBoard } from "../useBoard";
import { readDayDebrief } from "./daily";
import { readFigures } from "./figures";
import { readLessonDebrief } from "./lesson";
import { readStandings } from "./standings";
import { CANNOT_SHOW, watchKey } from "./flights";

const MOST_FIGURES_COMPACT = 3;

/** A headset has no room for them, nor a phone that says why it was not rated. */
const countFigures = (
  { isCompact, isWorn }: BoardContext,
  isUnranked: boolean,
): number => {
  if (isWorn || (isUnranked && isCompact)) return 0;

  return isCompact ? MOST_FIGURES_COMPACT : Infinity;
};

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

/** Shows a fight to everybody, once the server has it. A headset has no room for it. */
const shareKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const flown = readFlown(dogfight);

  if (!flown || flown.serverId === null || isInVr()) return [];

  const isOn = isShown(flown);

  return [
    {
      id: "share-flight",
      name: isOn ? "In the gallery" : "Share in gallery",
      spoken: isOn
        ? "In the gallery, for everybody to see. Take it out"
        : "Share it with everybody in the gallery",
      isOn,
      press: () => void toggleShown(flown),
    },
  ];
};

/** Why it cannot be seen, or not be shared. */
const readTrouble = (dogfight: Dogfight): string | null => {
  const flown = readFlown(dogfight);
  const { refused } = useSharing.getState();

  if (!flown) return null;
  if (refused && refused.id === flown.serverId) return refused.words;

  return flown.key === useFlightReplay.getState().failed ? CANNOT_SHOW : null;
};

/** What there is to see from outside. Of a fight that is on nothing is kept yet. */
const readOutside = (
  dogfight: Dogfight,
  code: string | undefined,
): readonly LiveKey[] => {
  if (code !== undefined) return watchLiveKeys(dogfight, code);

  // One who only watched has not flown it
  return useDogfight.getState().watching === null
    ? [...watchKeys(dogfight), ...shareKeys(dogfight)]
    : [];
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

/** After a fight between two, or a flight in the playground. */
const readOwnFight = (
  context: BoardContext,
  result: Ended,
): Pick<LivePage, "title" | "hero" | "lines"> => {
  const state = useDogfight.getState();
  const { lastWish, mode, opponent } = state;
  const { dogfight } = context;
  const { downed, tally } = dogfight.combat;
  const { score } = result;

  if (isPlayground(state)) {
    return {
      title: "After the flight",
      hero: { picture: "playground", text: PLAYGROUND_TITLE },
      lines: [
        describeEnding(result, true),
        ...(downed > 0 ? [describeDowned(downed)] : []),
      ],
    };
  }

  const isUnranked = lastWish?.type === "queue" && mode === "friendly";
  const figures = readFigures(tally.read(), {
    rating: result.rating,
    seconds: readFlown(dogfight)?.seconds ?? null,
  });

  return {
    title: opponent ? `Against ${opponent.callsign}` : "After the fight",
    hero: {
      picture: score,
      text: TITLES[score],
      isBad: score === "lost",
      figures: figures.slice(0, countFigures(context, isUnranked)),
    },
    lines: [
      describeEnding(result, false),
      ...(isUnranked
        ? [
            "Unrated: too many fights today between the same two pilots or on one network.",
          ]
        : []),
    ],
  };
};

/** A headset, whose letters are larger, has room for a single row. */
const inRows = (
  { isCompact, isWorn }: BoardContext,
  again: readonly LiveKey[],
  others: readonly LiveKey[],
): LivePage["groups"] => {
  if (isWorn) {
    const keys = [...again, ...others];

    return [{ columns: keys.length, keys }];
  }

  return [
    { columns: 1, keys: again },
    {
      columns: isCompact ? Math.min(others.length, 2) : others.length,
      keys: others,
    },
  ];
};

const readFightDebrief: ReadPage = (context) => {
  const { dogfight } = context;
  const state = useDogfight.getState();
  const { result, lastWish } = state;
  const isAlone = isPlayground(state);
  const back = backKey(dogfight, "Menu");

  if (!result) {
    return { title: "After the fight", groups: [{ columns: 1, keys: [back] }] };
  }

  const again = againKeys(dogfight, lastWish, isAlone);

  if (dogfight.combat.isAmongMany) {
    return {
      ...readStandings(result, ownSide(dogfight), [
        ...again,
        ...readOutside(dogfight, result.goesOn),
        back,
      ]),
      alert: readTrouble(dogfight),
    };
  }

  return {
    ...readOwnFight(context, result),
    alert: readTrouble(dogfight),
    groups: inRows(context, again, [
      ...watchKeys(dogfight),
      ...shareKeys(dogfight),
      back,
    ]),
  };
};
