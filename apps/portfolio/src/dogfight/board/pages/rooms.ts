import { goToStep } from "@/deck/useStep";
import type { Dogfight } from "../../combat/Dogfight";
import { useDogfight } from "../../combat/useDogfight";
import { askWhenAble } from "../../embed/askWhenAble";
import {
  type Battle,
  type ListedFight,
  type ListedRoom,
  type Room,
  type RoomTerms,
  SKIES,
  type Skill,
  type Sky,
} from "../../net/messages";
import type { BoardContext, LiveKey, LivePage, ReadPage } from "../liveBoard";
import { openPage, useBoard } from "../useBoard";

/** As `rooms.rs` has them: from a pair on each side to all that can fly. */
const JETS = [4, 6, 8] as const;
const SKILLS: readonly Skill[] = ["rookie", "veteran", "ace", "ai"];
/** For each on the list. More would be too small to press. */
const MOST_LISTED = 4;
const KEPT_FOR_FIGHTS = 2;
const TEAMS = [0, 1] as const;

const BATTLE_WORDS: Readonly<Record<Battle, string>> = {
  dogfight: "Dogfight",
  bvr: "BVR",
};
const SKY_WORDS: Readonly<Record<Sky, string>> = {
  day: "Clear day",
  night: "Night",
  storm: "Storm",
  nightStorm: "Stormy night",
};
const SKILL_WORDS: Readonly<Record<Skill, string>> = {
  rookie: "Rookies",
  veteran: "Veterans",
  ace: "Aces",
  ai: "Trained AI",
};

const formatWords = ({
  format,
  jets,
}: RoomTerms | Room | ListedRoom | ListedFight): string =>
  format === "teams"
    ? `${jets / 2} against ${jets / 2}`
    : `Each for itself, ${jets} jets`;

const describeTerms = (
  terms: RoomTerms | Room | ListedRoom | ListedFight,
): string =>
  [formatWords(terms), BATTLE_WORDS[terms.battle], SKY_WORDS[terms.sky]].join(
    ", ",
  );

const after = <Item>(items: readonly Item[], item: Item): Item =>
  items[(items.indexOf(item) + 1) % items.length]!;

const change = (terms: Partial<RoomTerms>): void =>
  useBoard.setState((state) => ({ terms: { ...state.terms, ...terms } }));

const roomKey = (dogfight: Dogfight, room: ListedRoom): LiveKey => ({
  id: `room-${room.code}`,
  name: formatWords(room),
  value: `${BATTLE_WORDS[room.battle]}, ${room.pilots}/${room.jets}`,
  spoken: `Go in: ${describeTerms(room)}, ${room.pilots} of ${room.jets} there`,
  press: () => {
    openPage("fight");
    askWhenAble(dogfight, { type: "join", code: room.code });
  },
});

const sinceWords = ({ seconds }: ListedFight): string =>
  seconds < 60 ? "Just begun" : `On for ${Math.floor(seconds / 60)} min`;

/** One that has begun is only there to be watched. */
const fightKey = (dogfight: Dogfight, fight: ListedFight): LiveKey => ({
  id: `watch-${fight.code}`,
  name: `Watch: ${formatWords(fight)}`,
  value: sinceWords(fight),
  spoken: `Watch live: ${describeTerms(fight)}`,
  press: () => {
    openPage("fight");
    askWhenAble(dogfight, { type: "watch", code: fight.code });
  },
});

/** Rooms to go into come first, but not so many that no fight is seen. */
const listedKeys = (
  dogfight: Dogfight,
  isWorn: boolean,
): readonly LiveKey[] => {
  const state = useDogfight.getState();
  // Seen from outside it would make a wearer sick
  const fights = isWorn ? [] : state.fights;
  const rooms = (state.rooms ?? []).slice(
    0,
    MOST_LISTED - Math.min(fights.length, KEPT_FOR_FIGHTS),
  );

  return [
    ...rooms.map((room) => roomKey(dogfight, room)),
    ...fights
      .slice(0, MOST_LISTED - rooms.length)
      .map((fight) => fightKey(dogfight, fight)),
  ];
};

/** The public rooms, and the way to one of one's own. */
export const readRooms: ReadPage = ({ dogfight, isCompact, isWorn }) => {
  const { rooms, isOnline } = useDogfight.getState();
  const shown = listedKeys(dogfight, isWorn);
  const none =
    isOnline === true && rooms !== null
      ? "No room is open now. Open one, and bots fly along if nobody comes."
      : "Asking the server for rooms.";

  return {
    title: "Rooms: up to eight jets",
    back: {
      id: "back",
      name: "Back",
      press: () => {
        openPage("fight");
        goToStep("people");
      },
    },
    lines: shown.length === 0 ? [none] : [],
    groups: [
      {
        columns: isCompact ? 1 : 2,
        keys: shown,
      },
      {
        columns: 2,
        keys: [
          {
            id: "new-room",
            name: "Open a room",
            isMain: true,
            press: () => openPage("openRoom"),
          },
          {
            id: "type-code",
            name: "Type a code",
            press: () => openPage("join"),
          },
        ],
      },
    ],
  };
};

/** Each goes to the next answer as it is pressed: a page for each would be six. */
const termKeys = (terms: RoomTerms): readonly LiveKey[] => [
  {
    id: "room-public",
    name: "Who comes in",
    value: terms.isPublic ? "Anybody" : "By code",
    press: () => change({ isPublic: !terms.isPublic }),
  },
  {
    id: "room-format",
    name: "Sides",
    value: terms.format === "teams" ? "Two teams" : "Each for itself",
    press: () =>
      change({ format: terms.format === "teams" ? "freeForAll" : "teams" }),
  },
  {
    id: "room-jets",
    name: "Jets",
    value: String(terms.jets),
    press: () => change({ jets: after<number>(JETS, terms.jets) }),
  },
  {
    id: "room-battle",
    name: "Battle",
    value: BATTLE_WORDS[terms.battle],
    press: () =>
      change({ battle: terms.battle === "bvr" ? "dogfight" : "bvr" }),
  },
  {
    id: "room-sky",
    name: "Sky",
    value: SKY_WORDS[terms.sky],
    press: () => change({ sky: after(SKIES, terms.sky) }),
  },
  {
    id: "room-skill",
    name: "Bots",
    value: SKILL_WORDS[terms.skill],
    press: () => change({ skill: after(SKILLS, terms.skill) }),
  },
];

/** What is flown in a room of one's own. */
export const readOpenRoom: ReadPage = ({ dogfight, isCompact }) => {
  const { terms } = useBoard.getState();

  return {
    title: "Your room",
    back: { id: "back", name: "Back", press: () => openPage("rooms") },
    lines: isCompact
      ? []
      : [
          terms.isPublic
            ? "It starts by itself after 45 seconds. Bots take the empty seats."
            : "It starts when you say so. Bots take the empty seats.",
        ],
    groups: [
      { columns: isCompact ? 2 : 3, keys: termKeys(terms) },
      {
        columns: 1,
        keys: [
          {
            id: "open-room",
            name: "Open the room",
            isMain: true,
            press: () => {
              openPage("fight");
              askWhenAble(dogfight, { type: "room", terms });
            },
          },
        ],
      },
    ],
  };
};

const startWords = ({ startsInSeconds, isHost }: Room): string => {
  if (startsInSeconds === 0) return "Starting.";
  if (startsInSeconds !== null) return `Starts in ${startsInSeconds} s.`;

  return isHost ? "Start when all are there." : "The host starts the fight.";
};

const teamKeys = (dogfight: Dogfight, room: Room): readonly LiveKey[] => {
  const own = room.members.find(({ isYou }) => isYou)?.team;

  return room.format === "teams"
    ? TEAMS.map((team) => ({
        id: `team-${team}`,
        name: `Team ${team + 1}`,
        value: `${room.members.filter((member) => member.team === team).length}/${room.jets / 2}`,
        isOn: own === team,
        press: () => dogfight.chooseTeam(team),
      }))
    : [];
};

const waitingKeys = (dogfight: Dogfight, room: Room): readonly LiveKey[] => [
  ...teamKeys(dogfight, room),
  ...(room.isHost
    ? [
        {
          id: "begin-room",
          name: "Start now",
          spoken: "Start now, with bots in the empty seats",
          isMain: true,
          press: () => dogfight.beginRoom(),
        },
      ]
    : []),
  {
    id: "leave-room",
    name: "Leave",
    spoken: "Leave the room",
    press: () => dogfight.cancel(),
  },
];

/** The room that the visitor waits in, and who is there. */
export const readRoom = (
  { dogfight, isCompact, isWorn }: BoardContext,
  room: Room,
): LivePage => {
  const keys = waitingKeys(dogfight, room);

  return {
    title: room.isPublic ? "Your room" : `Code  ${[...room.code].join(" ")}`,
    lines: [
      ...(isCompact || isWorn ? [] : [describeTerms(room)]),
      startWords(room),
    ],
    entries: room.members.map(({ callsign, team, isYou }) => ({
      name: callsign,
      value: [
        ...(room.format === "teams" ? [`Team ${team + 1}`] : []),
        ...(isYou ? ["you"] : []),
      ].join(", "),
      isOwn: isYou,
    })),
    // The pilots take up all the room that there is
    tabs: [],
    groups: [{ columns: keys.length, keys }],
  };
};
