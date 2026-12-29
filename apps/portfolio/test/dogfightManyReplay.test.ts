import { beforeEach, describe, expect, it, vi } from "vitest";
import { planClip } from "@/dogfight/clips/planClip";
import { readServerFlights } from "@/dogfight/flights/flight";
import { findJustFlown } from "@/dogfight/flights/findJustFlown";
import type { Rules } from "@/dogfight/flight/Rules";
import type { Side } from "@/dogfight/net/messages";
import { SIDES } from "@/dogfight/net/messages";
import { FlightReplay } from "@/dogfight/replay/FlightReplay";
import { useFlightReplay } from "@/dogfight/replay/useFlightReplay";

const FRAMES_A_SECOND = 15;
const STEPS_A_FRAME = 4;
const SECONDS = 40;
const FRAME = 1 / 60;
const PLAYERS = ["Falcon", "Viper", "Eagle", "Raven"];

/** One and two fly against three and four, who go down one after the other. */
const TEAMS: readonly Side[] = ["one", "one", "three", "three"];
const LOSSES = [
  { seconds: 10, side: "one", by: "three" },
  { seconds: 20, side: "three", by: "two" },
  { seconds: SECONDS, side: "four", by: "two" },
] as const;

const jetAt = (place: number, seconds: number) => ({
  position: [place * 1000, 3000, -200 * seconds],
  velocity: [0, 0, -200],
  attitude: [0, 0, 0, 1],
  surfaces: [0, 0, 0, 0],
  throttle: 0.8,
  health: 100,
  airframe: [],
  damage: undefined,
  isFiring: false,
  isBayOpen: false,
  systems: { engines: [1, 1], auxiliary: 0, gear: 0, ice: 0 },
});

const lossOf = (place: number) =>
  LOSSES.find(({ side }) => side === SIDES[place]);

const eventsUntil = (frame: number) =>
  LOSSES.filter(({ seconds }) => seconds * FRAMES_A_SECOND === frame).map(
    ({ side, by }) => ({ type: "downed", side, ending: "shotDown", by }),
  );

vi.mock("@/dogfight/net/messages", async (original) => {
  const messages = await original<typeof import("@/dogfight/net/messages")>();

  // Only what a replay takes from a frame is written here
  return {
    ...messages,
    recordedFrame: {
      safeParse: (data: unknown) => ({ success: data !== null, data }),
    },
  };
});

const showFrame = (frame: number, side: Side) => {
  const seconds = frame / FRAMES_A_SECOND;
  const own = SIDES.indexOf(side);
  const isThere = (place: number) =>
    seconds < (lossOf(place)?.seconds ?? Infinity);

  return {
    view: {
      you: { ...jetAt(own, seconds), stores: {} },
      foe: null,
      others: [0, 1, 2, 3]
        .filter((place) => place !== own && isThere(place))
        .map((id) => ({
          ...jetAt(id, seconds),
          id,
          isFriend: TEAMS[id] === TEAMS[own],
          wingStores: {},
        })),
      fallen: isThere(own) ? null : "shotDown",
      missiles: [],
      step: frame * STEPS_A_FRAME,
      sky: "day",
      windSeed: null,
    },
    events: eventsUntil(frame),
    turns: [0, 1, 2, 3].map((place) => ({
      rates: [0, 0, 0],
      loadFactor: 1 + place,
    })),
    end:
      frame === SECONDS * FRAMES_A_SECOND
        ? { winner: "one", ending: "shotDown" }
        : null,
  };
};

const rules = {
  openRecording: () => SECONDS * FRAMES_A_SECOND + 1,
  showFrame,
  groundHeight: () => 0,
} as unknown as Rules;

const createFile = (): Uint8Array => {
  const header = new TextEncoder().encode(
    JSON.stringify({
      teams: TEAMS,
      rangeHasTargets: null,
      events: LOSSES.map(({ seconds, side, by }) => [
        seconds * 60,
        { type: "downed", side, ending: "shotDown", by },
      ]),
    }),
  );
  const file = new Uint8Array(11 + header.length);

  new DataView(file.buffer).setUint32(7, header.length, true);
  file.set(header, 11);

  return file;
};

const open = (side: Side) => {
  const listener = {
    onCut: vi.fn(),
    onEvent: vi.fn(),
    onFall: vi.fn(),
    onTurn: vi.fn(),
  };
  const film = new FlightReplay(rules);

  film.listen(listener);
  expect(
    film.open(createFile(), {
      side,
      opponent: "3 others",
      players: PLAYERS,
      paints: [],
    }),
  ).toBe(true);

  return { film, listener };
};

const play = (film: FlightReplay, seconds: number): void => {
  for (let now = 0; now < seconds; now += FRAME) film.advance(FRAME);
};

const followed = () => useFlightReplay.getState().followed;

beforeEach(() => useFlightReplay.setState({ flight: null }));

describe("the jets of a fight among many", () => {
  it("has each jet in a seat of its own, where it flew", () => {
    const { film } = open("two");

    film.seek(5);
    expect(film.own.position.x).toBeCloseTo(1000);
    expect(film.foe.position.x).toBeCloseTo(0);
    expect(film.jet3.position.x).toBeCloseTo(2000);
    expect(film.jet4.position.x).toBeCloseTo(3000);
    expect(film.jet4.position.z).toBeCloseTo(-1000);
    expect(film.jet4.loadFactor).toBe(4);
    expect(film.jet5.isSeen).toBe(false);
  });

  it("knows everybody by name and by team", () => {
    open("two");

    expect(useFlightReplay.getState().flight?.jets).toEqual([
      { who: "own", callsign: "You", team: "own" },
      { who: "foe", callsign: "Falcon", team: "friend" },
      { who: "jet3", callsign: "Eagle", team: "foe" },
      { who: "jet4", callsign: "Raven", team: "foe" },
    ]);
  });
});

describe("the replay of a fight among many", () => {
  it("looks after who is lost, and goes on with who did it", () => {
    const { film, listener } = open("one");

    film.seek(9);
    play(film, 3);
    expect(listener.onEvent).toHaveBeenCalledTimes(1);
    expect(film.own.isSeen).toBe(false);
    expect(film.own.velocity.y).toBeLessThan(0);
    expect(followed()).toBe("own");
    expect(film.subject).toBe(film.own);

    // It went by slower round the loss
    play(film, 5);
    expect(followed()).toBe("jet3");
    expect(film.subject).toBe(film.jet3);
  });

  it("is back with whom the visitor chose before they were lost", () => {
    const { film } = open("one");

    film.seek(15);
    expect(film.own.isSeen).toBe(false);
    expect(followed()).toBe("jet3");
    film.seek(5);
    expect(followed()).toBe("own");
    expect(film.own.isSeen).toBe(true);
  });

  it("looks for nobody who was lost before the moment it is taken to", () => {
    const { film } = open("two");

    film.seek(19);
    play(film, 5);
    expect(film.victim).toBe(film.jet3);

    film.seek(21);
    film.advance(FRAME);
    expect(film.victim).not.toBe(film.jet3);
    expect(film.victim.isSeen).toBe(true);
  });

  it("goes round the others that still fly", () => {
    const { film } = open("one");
    const seen: string[] = [];

    film.seek(25);
    film.follow("foe");
    for (let i = 0; i < 2; i += 1) {
      film.followNextJet();
      seen.push(followed());
    }
    expect(seen).toEqual(["jet4", "foe"]);
  });

  it("burns on after the last one is lost at its end", () => {
    const { film } = open("two");

    film.follow("jet4");
    film.seek(SECONDS - 1);
    play(film, 4);
    expect(useFlightReplay.getState().isPlaying).toBe(true);
    expect(film.jet4.isSeen).toBe(false);
    expect(film.victim).toBe(film.jet4);
    expect(film.shooter).toBe(film.own);
    play(film, 8);
    expect(useFlightReplay.getState().isPlaying).toBe(false);
  });
});

describe("the kills among many", () => {
  it("are all there, and those of the visitor are known", () => {
    const { film } = open("two");

    expect(film.kills).toEqual([10, 20, SECONDS]);
    expect(film.ownKills).toEqual([20, SECONDS]);
    expect(film.victimAt(20)).toBe("jet3");
    expect(film.leadAt(20)).toBe("own");
    expect(film.leadAt(10)).toBe("jet3");
  });

  it("are filmed with the visitor's own before all others", () => {
    expect(planClip(0, 40, [10, 20, 30], [20]).killSeconds).toBe(20);
    expect(planClip(14, 40, [15, 20, 30], [20]).killSeconds).toBe(20);
    expect(planClip(14, 60, [15, 40], [40]).killSeconds).toBe(15);
  });
});

describe("a room flight on the list", () => {
  const flights = readServerFlights([
    {
      id: 4,
      mode: "room",
      side: "three",
      opponent: "3 others",
      players: PLAYERS,
      paints: [],
      score: "won",
      ending: "shotDown",
      seconds: 90,
      endedAt: 1000,
    },
  ]);

  it("is read, and found once it was just flown", () => {
    const now = 1_010_000;
    const fight = { mode: "room", opponent: undefined } as const;

    expect(findJustFlown(flights, fight, now)?.serverId).toBe(4);
    expect(
      findJustFlown(flights, { ...fight, mode: "ranked" }, now),
    ).toBeNull();
  });
});
