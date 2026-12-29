import { afterEach, describe, expect, it, vi } from "vitest";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { readDebrief } from "@/dogfight/board/pages/debrief";
import { useBoard } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { FightTally } from "@/dogfight/stats/FightTally";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import type { ListedFlight } from "@/dogfight/flights/flight";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const FLOWN = {
  key: "local-1",
  opponent: "Ace",
  seconds: 84.6,
} as ListedFlight;
const WIDE_SCREEN = {
  isCompact: false,
  isSideways: false,
  isWorn: false,
  layout: null,
} as const;

const readKeys = (ending: string): readonly string[] => {
  const dogfight = {
    combat: { downed: 0, tally: new FightTally() },
    flights: { last: FLOWN },
  } as unknown as Dogfight;

  useDogfight.setState({
    mode: "training",
    stage: "debrief",
    result: { score: "won", ending, rating: null } as never,
    lastWish: { type: "train", skill: "ace" },
  });

  return readDebrief({
    dogfight,
    ...WIDE_SCREEN,
  }).groups.flatMap(({ keys }) => keys.map(({ id }) => id));
};

const giveEncoder = (): void => {
  vi.stubGlobal("VideoEncoder", {});
  vi.stubGlobal("OfflineAudioContext", {});
};

afterEach(() => {
  vi.unstubAllGlobals();
  useDogfight.setState(useDogfight.getInitialState());
  useBoard.setState(useBoard.getInitialState());
});

describe("a clip after a fight", () => {
  it("is offered once a jet was lost", () => {
    giveEncoder();

    expect(readKeys("shotDown")).toContain("share-clip");
    expect(readKeys("forfeited")).not.toContain("share-clip");
  });

  it("is not offered where no video can be written", () => {
    expect(readKeys("shotDown")).not.toContain("share-clip");
  });
});

describe("what a lost fight came to", () => {
  const readLost = (
    rating: { before: number; after: number } | null,
    isCompact = false,
  ) => {
    const tally = new FightTally();

    tally.take(
      { type: "hit", on: "two", weapon: "gun", damage: 9 } as never,
      "one",
    );
    for (const weapon of ["longRange", "shortRange"] as const) {
      tally.take({ type: "launched", by: "one", missile: 1, weapon }, "one");
    }
    useDogfight.setState({
      mode: "training",
      stage: "debrief",
      opponent: { callsign: "Ace", rating: null },
      result: { type: "ended", score: "lost", ending: "shotDown", rating },
      lastWish: { type: "train", skill: "ace" },
    });

    return readDebrief({
      dogfight: {
        combat: { downed: 0, tally },
        flights: { last: FLOWN },
      } as unknown as Dogfight,
      ...WIDE_SCREEN,
      isCompact,
    });
  };

  it("names the opponent, and says in red that it was lost", () => {
    expect(readLost(null)).toMatchObject({
      title: "Against Ace",
      hero: { picture: "lost", text: "You lost", isBad: true },
      lines: ["You were shot down."],
    });
  });

  it("counts the visitor's hits and missiles, and the time", () => {
    expect(readLost(null).hero?.figures).toEqual([
      { name: "Hits landed", value: "1" },
      { name: "Hits taken", value: "0" },
      { name: "Missiles fired", value: "2" },
      { name: "Time flown", value: "1:25" },
    ]);
  });

  it("has the rating first, and on a small screen little else", () => {
    expect(
      readLost({ before: 1212, after: 1196.4 }, true).hero?.figures,
    ).toEqual([
      { name: "Rating \u221216", value: "1196" },
      { name: "Hits landed", value: "1" },
      { name: "Hits taken", value: "0" },
    ]);
  });
});

describe("the room for a lost fight", () => {
  it.each([
    ["on a wide screen", {}, FLYING_ROOM],
    ["on a phone", { isCompact: true }, COMPACT_ROOM],
    [
      "on a phone held sideways",
      { isCompact: true, isSideways: true },
      SIDEWAYS_ROOM,
    ],
    ["in a headset", { isWorn: true }, WORN_ROOM],
  ])("is enough %s", (_where, shape, room) => {
    const dogfight = {
      combat: { downed: 0, tally: new FightTally() },
    } as unknown as Dogfight;
    const board = () =>
      toBoard(readBoard({ dogfight, ...WIDE_SCREEN, ...shape }));

    giveEncoder();
    useBoard.setState({ flown: FLOWN });
    useDogfight.setState({
      stage: "debrief",
      opponent: { callsign: "Cobalt Tempest 35", rating: 1500 },
      result: {
        type: "ended",
        score: "lost",
        ending: "shotDown",
        rating: { before: 1500, after: 1480 },
      },
      lastWish: { type: "queue" },
    });
    for (const mode of ["ranked", "friendly"] as const) {
      useDogfight.setState({ mode });
      expectToFit(board(), room);
    }
  });
});
