import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage, useBoard } from "@/dogfight/board/useBoard";
import { Combat } from "@/dogfight/combat/Combat";
import { Dogfight } from "@/dogfight/combat/Dogfight";
import { NO_DAMAGE } from "@/dogfight/combat/parts";
import { SEATS, seatAt } from "@/dogfight/combat/seats";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { useSpectator } from "@/dogfight/combat/useSpectator";
import { Rules } from "@/dogfight/flight/Rules";
import { PilotInput } from "@/dogfight/input/PilotInput";
import {
  type ListedFight,
  type Matched,
  type PilotMessage,
  readMessage,
  SIDES,
  type View,
} from "@/dogfight/net/messages";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";
import { createEmptyAirfields } from "./noAirfields";

const FRAME = 1 / 60;
const CODE = "K7MNPQ";

const jetAt = (x: number) => ({
  position: [x, 3000, 0],
  velocity: [0, 0, -200],
  attitude: [0, 0, 0, 1],
  surfaces: [0, 0, 0, 0],
  throttle: 1,
  health: 100,
  airframe: [1, 1, 1, 1, 1],
  damage: NO_DAMAGE,
  isFiring: false,
  isBayOpen: false,
  systems: { engines: [1, 1], auxiliary: 0, gear: 0, ice: 0 },
  wingStores: {},
});

/** What whoever watches is told: each jet a kilometre from the one before. */
const viewOf = (step: number, places: readonly number[]): View =>
  ({
    type: "view",
    fight: 7,
    step,
    phase: "live",
    seconds: 300,
    sky: "day",
    windSeed: null,
    you: { ...jetAt(0), acknowledged: 0, fuelKilograms: 4000, stores: {} },
    foe: null,
    others: places.map((id) => ({
      ...jetAt((id + 1) * 1000),
      id,
      isFriend: false,
    })),
    fallen: "forfeited",
    missiles: [],
    sensors: {
      tracks: [],
      targetId: null,
      missileWarnings: [],
      radarWarnings: [],
    },
  }) as unknown as View;

const MATCHED = {
  type: "matched",
  fight: 7,
  mode: "room",
  side: "one",
  battle: "dogfight",
  opponent: { callsign: "7 others", rating: null },
  arenaMeters: 20_000,
  stepsPerSecond: 60,
  isResumed: false,
  watching: CODE,
  players: SIDES.map((side) => ({
    side,
    team: side,
    isBot: true,
    callsign: `Pilot ${side}`,
  })),
} as const satisfies Matched;

const ALL = SIDES.map((_side, place) => place);

const beginToWatch = () => {
  const sent: PilotMessage[] = [];
  const rules = {
    hang: () => {},
    airfields: () => [],
    groundHeight: () => 0,
  } as unknown as Rules;
  const combat = new Combat(
    rules,
    { send: (message) => sent.push(message), close: () => {} },
    new PilotInput([]),
  );

  vi.spyOn(combat.own, "correct").mockImplementation(() => {});
  combat.begin(MATCHED, { assignment: {}, arePylonsFitted: false });
  combat.advance(FRAME);
  combat.take(viewOf(1, ALL));
  combat.advance(FRAME);

  return { combat, sent };
};

/** Where all that are drawn are, in kilometres, by their seats. */
const drawn = ({ shown }: Combat): readonly (number | null)[] =>
  SEATS.map((who) =>
    shown[who].isSeen ? Math.round(shown[who].position.x / 1000) : null,
  );

describe("a fight that is only watched", () => {
  it("shows each of eight jets once, with the first in the middle", () => {
    const { combat, sent } = beginToWatch();

    expect(combat.isOut).toBe(true);
    expect(combat.spectator.watched).toBe("own");
    expect(drawn(combat)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(sent).toEqual([]);
  });

  it("has the next jet change places with it, and back", () => {
    const { combat } = beginToWatch();

    combat.act("launch");
    combat.act("launch");
    combat.advance(FRAME);
    combat.act("nextTarget");
    combat.advance(FRAME);
    combat.advance(FRAME);
    expect(drawn(combat)).toEqual([3, 2, 1, 4, 5, 6, 7, 8]);
    expect(combat.seatOf("three")).toBe("own");
    expect(combat.seatOf("one")).toBe(seatAt(2, "one"));
    expect(combat.seatOf("two")).toBe("foe");

    for (let press = 0; press < 6; press += 1) {
      combat.act("launch");
      combat.advance(FRAME);
    }
    expect(drawn(combat)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("stays a moment where the one that is watched was lost", () => {
    const { combat } = beginToWatch();

    combat.act("launch");
    combat.advance(FRAME);
    combat.take(
      viewOf(
        4,
        ALL.filter((id) => id !== 1),
      ),
    );
    combat.advance(1);
    expect(drawn(combat)).toEqual([null, 1, 3, 4, 5, 6, 7, 8]);
    expect(Math.round(combat.shown.own.position.x)).toBe(2000);

    combat.advance(3);
    expect(combat.shown.own.isSeen).toBe(true);
    expect(drawn(combat).filter((place) => place !== null)).toHaveLength(7);
  });

  it("goes through the cameras by the key that looks", () => {
    const { combat } = beginToWatch();

    combat.act("lookAtFoe");
    expect(useSpectator.getState().angle).toBe("tail");
    useSpectator.setState(useSpectator.getInitialState());
  });
});

const sent: PilotMessage[] = [];
let hear: ((event: { data: string }) => void) | undefined;

class OpenSocket {
  static readonly OPEN = 1;
  readonly readyState = OpenSocket.OPEN;
  addEventListener(type: string, listener: typeof hear): void {
    if (type === "message") hear = listener;
  }
  close(): void {}
  send(text: string): void {
    sent.push(JSON.parse(text) as PilotMessage);
  }
}

const exports = {
  ...createEmptyAirfields(),
  numbers: () => 0,
  shot: () => 0,
  air: () => 0,
  map_meters: () => 120_000,
};
let dogfight: Dogfight;

const say = (message: object): void =>
  hear?.({ data: JSON.stringify(message) });
const read = (isCompact = false, isSideways = false, isWorn = false) =>
  toBoard(readBoard({ dogfight, isCompact, isSideways, isWorn, layout: null }));
const keysOf = (isWorn = false): readonly string[] =>
  read(false, false, isWorn).groups.flatMap(({ keys }) =>
    keys.map(({ id }) => id),
  );
const fightOf = (code: string): ListedFight => ({
  code,
  isPublic: true,
  format: "freeForAll",
  battle: "bvr",
  sky: "nightStorm",
  jets: 8,
  skill: "ace",
  pilots: 3,
  seconds: 200,
});

/** A page with a server, for each test anew. */
const setUp = (): void => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", OpenSocket);
    vi.stubGlobal("addEventListener", () => {});
    vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
    vi.stubGlobal("document", { addEventListener: () => {} });
    vi.stubGlobal("window", { parent: {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    dogfight = new Dogfight(new Rules({ exports }), "wss://site.test");
    useDogfight.setState({ isOnline: true });
    sent.length = 0;
  });
  afterEach(() => {
    dogfight.dispose();
    useDogfight.setState(useDogfight.getInitialState());
    useBoard.setState(useBoard.getInitialState());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
};

describe("the way to watch", () => {
  setUp();

  it("is a key for each public fight, beside the rooms", () => {
    const { seconds: _seconds, ...room } = fightOf("ROOM");
    const rooms = Array.from({ length: 5 }, (_room, index) => ({
      ...room,
      code: `ROOM${index}`,
      startsInSeconds: 9,
    }));

    say({ type: "rooms", rooms, fights: [fightOf("ON1"), fightOf("ON2")] });
    openPage("rooms");
    expect(keysOf().slice(0, 4)).toEqual([
      "room-ROOM0",
      "room-ROOM1",
      "watch-ON1",
      "watch-ON2",
    ]);
    // In a headset they are seen on a screen
    expect(keysOf(true)).toContain("watch-ON1");
    expectToFit(read(), FLYING_ROOM);
    expectToFit(read(true), COMPACT_ROOM);
    expectToFit(read(true, true), SIDEWAYS_ROOM);

    pressKey(dogfight, "watch-ON2");
    expect(sent).toEqual([{ type: "watchRoom", code: "ON2" }]);
  });

  it("knows of an older server that lets nobody watch", () => {
    expect(readMessage('{ "type": "rooms", "rooms": [] }')).toMatchObject({
      fights: [],
    });
  });
});

describe("whoever watches", () => {
  setUp();

  it("comes back to it once the line was cut, or to the menu if it is over", () => {
    say(MATCHED);
    expect(useDogfight.getState()).toMatchObject({
      stage: "fight",
      watching: CODE,
    });
    say({
      type: "welcome",
      pilot: {
        callsign: "Me",
        rating: 1500,
        deviation: 1,
        wins: 0,
        draws: 0,
        losses: 0,
      },
      token: null,
    });
    expect(sent).toContainEqual({ type: "watchRoom", code: CODE });

    say({ type: "refused", reason: "noSuchCode" });
    expect(useDogfight.getState()).toMatchObject({
      stage: "lobby",
      watching: null,
    });
  });

  it("ends with a press, and nothing that is still on its way brings it back", () => {
    say(MATCHED);
    dogfight.leaveFight();
    vi.advanceTimersByTime(1000);
    expect(sent).toContainEqual({ type: "leave" });
    say({ type: "ended", score: "drawn", ending: "timeUp", rating: null });
    expect(useDogfight.getState().stage).toBe("lobby");
  });
});

describe("the end of what was watched", () => {
  setUp();

  it("tells who has won, and not that the visitor has", () => {
    const standings = SIDES.map((side, place) => ({
      side,
      team: SIDES[place % 2]!,
      kills: 1,
      damageTaken: 100,
      fallen: place === 3 ? null : "shotDown",
    }));

    say(MATCHED);
    say({
      type: "ended",
      score: "drawn",
      ending: "shotDown",
      rating: null,
      standings,
    });
    expect(read()).toMatchObject({
      title: "Fight over",
      lines: ["Team 2 has won."],
    });
    expect(read().entries.some(({ isOwn }) => isOwn === true)).toBe(false);
    expect(keysOf()).toEqual(["back"]);
  });

  it("is offered to one who gives up while the others go on", () => {
    const { watching: _watching, ...flown } = MATCHED;

    say(flown);
    say({
      type: "ended",
      score: "lost",
      ending: "forfeited",
      rating: null,
      standings: [],
      goesOn: CODE,
    });
    expect(keysOf()).toContain("watch-live");
    pressKey(dogfight, "watch-live");
    vi.advanceTimersByTime(1000);
    expect(useDogfight.getState().stage).toBe("lobby");
    expect(sent).toContainEqual({ type: "watchRoom", code: CODE });
  });
});
