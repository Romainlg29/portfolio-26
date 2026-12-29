import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/deck/board";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage, useBoard } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { RoomClock } from "@/dogfight/combat/RoomClock";
import { useDogfight, type Wish } from "@/dogfight/combat/useDogfight";
import type { ListedFlight } from "@/dogfight/flights/flight";
import {
  type Ended,
  readMessage,
  type Room,
  SIDES,
} from "@/dogfight/net/messages";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const TERMS = {
  isPublic: false,
  format: "teams",
  battle: "bvr",
  sky: "nightStorm",
  jets: 8,
  skill: "veteran",
} as const;
const LONG_NAME = "Crimson Thunderbolt 88";

const asked: Wish[] = [];
const dogfight = {
  ask: (wish: Wish) => asked.push(wish),
  chooseTeam: vi.fn<(team: number) => void>(),
  beginRoom: vi.fn<() => void>(),
  combat: { downed: 0, side: "three", isAmongMany: true },
  flights: { last: null },
} as unknown as Dogfight;

const read = (isCompact = false, isSideways = false, isWorn = false): Board =>
  toBoard(readBoard({ dogfight, isCompact, isSideways, isWorn, layout: null }));

const expectToFitAnywhere = (): void => {
  expectToFit(read(), FLYING_ROOM);
  expectToFit(read(true), COMPACT_ROOM);
  expectToFit(read(true, true), SIDEWAYS_ROOM);
  expectToFit(read(false, false, true), WORN_ROOM);
};

const roomOf = (count: number, isHost: boolean): Room => ({
  type: "room",
  code: "K7MNPQ",
  ...TERMS,
  members: Array.from({ length: count }, (_member, index) => ({
    callsign: LONG_NAME,
    team: index % 2,
    isYou: index === 0,
  })),
  isHost,
  startsInSeconds: null,
});

const keysOf = ({ groups }: Board): readonly string[] =>
  groups.flatMap(({ keys }) => keys.map(({ id }) => id));

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", { fullscreenEnabled: true });
  vi.stubGlobal("window", { parent: { document } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  asked.length = 0;
  useDogfight.setState({ ...useDogfight.getInitialState(), isOnline: true });
  useBoard.setState(useBoard.getInitialState());
});
afterEach(() => vi.unstubAllGlobals());

describe("the way into a room", () => {
  it("opens one with what was chosen", () => {
    openPage("rooms");
    pressKey(dogfight, "new-room");
    for (const id of ["public", "format", "battle", "jets", "sky"]) {
      pressKey(dogfight, `room-${id}`);
    }
    pressKey(dogfight, "open-room");
    expect(asked).toEqual([
      {
        type: "room",
        terms: {
          ...TERMS,
          sky: "night",
          jets: 4,
        },
      },
    ]);
  });

  it("goes into one that is listed", () => {
    const listed = { ...TERMS, isPublic: true, pilots: 2, startsInSeconds: 9 };

    useDogfight.setState({
      rooms: Array.from({ length: 9 }, (_room, index) => ({
        ...listed,
        code: `ROOM${index}`,
      })),
    });
    openPage("rooms");
    expectToFitAnywhere();
    pressKey(dogfight, "room-ROOM1");
    expect(asked).toEqual([{ type: "join", code: "ROOM1" }]);
  });
});

describe("a room that is waited in", () => {
  it.each([1, 5, 8])("has room for all of its %i pilots", (count) => {
    useDogfight.setState({ room: roomOf(count, true) });
    expect(read().title).toContain("K 7 M N P Q");
    expect(read().entries).toHaveLength(count);
    expectToFitAnywhere();
  });

  it("is begun by its host alone", () => {
    useDogfight.setState({ room: roomOf(3, false) });
    expect(keysOf(read())).not.toContain("begin-room");
    pressKey(dogfight, "team-1");
    expect(dogfight.chooseTeam).toHaveBeenCalledWith(1);

    useDogfight.setState({ room: roomOf(3, true) });
    pressKey(dogfight, "begin-room");
    expect(dogfight.beginRoom).toHaveBeenCalledOnce();
  });
});

describe("a public room, which starts by itself", () => {
  it("can be started at once by whoever opened it, and by nobody else", () => {
    useDogfight.setState({
      room: { ...roomOf(8, true), isPublic: true, startsInSeconds: 45 },
    });
    expect(keysOf(read())).toContain("begin-room");
    expectToFitAnywhere();

    useDogfight.setState({
      room: { ...roomOf(8, false), isPublic: true, startsInSeconds: 45 },
    });
    expect(keysOf(read())).not.toContain("begin-room");
  });
});

describe("the time until a room starts", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const hear = (clock: RoomClock, startsInSeconds: number | null): void => {
    const room = { ...roomOf(1, true), startsInSeconds };

    useDogfight.setState({ room });
    clock.follow(room);
  };

  it("counts down on the page, though the server says it once", () => {
    const clock = new RoomClock();

    hear(clock, 45);
    expect(read().lines).toContain("Starts in 45 s.");
    vi.advanceTimersByTime(3000);
    expect(read().lines).toContain("Starts in 42 s.");

    // Everybody is there
    hear(clock, 5);
    vi.advanceTimersByTime(2000);
    expect(read().lines).toContain("Starts in 3 s.");
    vi.advanceTimersByTime(9000);
    expect(read().lines).toContain("Starting.");
    clock.stop();
  });

  it("is over once the room is left, or has no time", () => {
    const clock = new RoomClock();

    hear(clock, 45);
    useDogfight.setState({ room: null });
    vi.advanceTimersByTime(2000);
    expect(useDogfight.getState().room).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    hear(clock, null);
    expect(vi.getTimerCount()).toBe(0);
  });
});

const FLOWN: ListedFlight = {
  key: "server-4",
  mode: "room",
  side: "three",
  opponent: "7 others",
  players: [],
  paints: [],
  score: "lost",
  ending: "shotDown",
  seconds: 90,
  endedAt: 1000,
  isShared: false,
  localId: null,
  serverId: 4,
};

describe("the end of a fight among many", () => {
  const endWith = (score: Ended["score"], areTeams: boolean): void =>
    useDogfight.setState({
      stage: "debrief",
      mode: "room",
      lastWish: { type: "room", terms: TERMS },
      players: SIDES.map((side) => ({
        side,
        team: side,
        isBot: false,
        callsign: LONG_NAME,
      })),
      result: {
        type: "ended",
        score,
        ending: "shotDown",
        rating: null,
        standings: SIDES.map((side, index) => ({
          side,
          team: areTeams ? SIDES[index % 2]! : side,
          kills: 7 - index,
          damageTaken: 12.4,
          fallen: index === 0 ? null : "shotDown",
        })),
      },
    });

  it.each([true, false])("tells how each has done (teams: %s)", (areTeams) => {
    endWith("lost", areTeams);

    const { title, entries, lines } = read();

    expect(title).toBe("You lost");
    expect(lines).toEqual(["You were shot down."]);
    expect(entries[0]).toMatchObject({ value: "7 kills, 12% damage" });
    expect(entries[0]!.name.includes("team 1")).toBe(areTeams);
    expect(entries.findIndex(({ isOwn }) => isOwn === true)).toBe(
      areTeams ? 1 : 2,
    );
    expect(keysOf(read())).toEqual(["again", "back"]);
    expectToFitAnywhere();
  });

  it("can be watched again, and shared, once the server has it", () => {
    vi.stubGlobal("VideoEncoder", vi.fn());
    vi.stubGlobal("OfflineAudioContext", vi.fn());
    endWith("lost", true);
    useBoard.setState({ flown: FLOWN });

    expect(keysOf(read())).toEqual([
      "again",
      "watch-flown",
      "share-clip",
      "share-flight",
      "back",
    ]);
    expectToFitAnywhere();
    useBoard.setState({ flown: null });
    vi.unstubAllGlobals();
  });
});

describe("the order of the pilots after a fight", () => {
  const standing = (place: number, team: number, change: object) => ({
    side: SIDES[place]!,
    team: SIDES[team]!,
    kills: 0,
    damageTaken: 100,
    fallen: "shotDown" as const,
    ...change,
  });
  const orderOf = (standings: ReturnType<typeof standing>[]) => {
    useDogfight.setState({
      stage: "debrief",
      mode: "room",
      result: {
        type: "ended",
        score: "lost",
        ending: "shotDown",
        rating: null,
        standings,
      },
    });

    return read().entries.map(({ value }) => value);
  };

  it("has the last in the air first, and then who shot down the most", () => {
    expect(
      orderOf([
        standing(0, 0, {}),
        standing(1, 1, { kills: 1 }),
        standing(2, 2, { kills: 2, damageTaken: 0, fallen: null }),
      ]),
    ).toEqual([
      "2 kills, 0% damage",
      "1 kill, shot down",
      "0 kills, shot down",
    ]);
  });

  it("keeps a team together, the better one first", () => {
    expect(
      orderOf([
        standing(0, 0, { kills: 3 }),
        standing(1, 1, { damageTaken: 40, fallen: null }),
        standing(2, 0, { kills: 1 }),
        standing(3, 1, { kills: 2 }),
      ]),
    ).toEqual([
      "0 kills, 40% damage",
      "2 kills, shot down",
      "3 kills, shot down",
      "1 kill, shot down",
    ]);
  });
});

describe("what the server says of rooms", () => {
  it("is read, and a fight between two still has no players", () => {
    expect(readMessage(JSON.stringify(roomOf(2, true)))).toEqual(
      roomOf(2, true),
    );
    expect(
      readMessage(JSON.stringify({ type: "refused", reason: "roomFull" })),
    ).not.toBeNull();
  });
});
