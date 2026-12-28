import { describe, expect, it } from "vitest";
import { cutAt, directFlight } from "@/dogfight/replay/directFlight";
import {
  type FlightMoment,
  killsOf,
  readMoments,
  type Telling,
} from "@/dogfight/replay/flightMoments";
import type { FilmedJet } from "@/dogfight/replay/roster";

const STEPS_A_SECOND = 60;
const JETS: readonly FilmedJet[] = [
  { who: "own", callsign: "You", team: "own" },
  { who: "foe", callsign: "Ace", team: "foe" },
];

const at = (
  seconds: number,
  event: Telling["events"][number][1],
): Telling["events"][number] => [seconds * STEPS_A_SECOND, event];

const read = (
  events: Telling["events"],
  changed: Partial<Telling> = {},
): readonly FlightMoment[] =>
  readMoments({
    events,
    side: "one",
    startSeconds: 0,
    endSeconds: 60,
    lost: [],
    ...changed,
  });

describe("what happened in a flight", () => {
  it("is told of the seats, from whichever side it was flown", () => {
    const events = [
      at(5, { type: "launched", by: "one", missile: 1, weapon: "shortRange" }),
    ];

    expect(read(events)[0]).toMatchObject({ type: "launch", by: "own" });
    expect(read(events, { side: "two" })[0]).toMatchObject({ by: "foe" });
  });

  it("has a burst of rounds and a salvo of flares as one each", () => {
    const moments = read([
      at(5, { type: "hit", on: "two", weapon: "gun" }),
      at(5.1, { type: "decoyReleased", by: "two" }),
      at(5.2, { type: "hit", on: "two", weapon: "gun" }),
      at(5.3, { type: "chaffReleased", by: "two" }),
      at(20, { type: "hit", on: "two", weapon: "gun" }),
    ]);

    expect(moments.map(({ type }) => type)).toEqual(["hit", "decoys", "hit"]);
  });

  it("says how long a missile flew, and whether it hit", () => {
    const moments = read([
      at(5, { type: "launched", by: "one", missile: 1, weapon: "longRange" }),
      at(6, { type: "launched", by: "two", missile: 2, weapon: "longRange" }),
      at(12, { type: "missileEnded", missile: 1, hasHit: false }),
      at(14, { type: "missileEnded", missile: 2, hasHit: true }),
    ]);

    expect(moments).toMatchObject([
      { missile: 1, untilSeconds: 12, hasHit: false },
      { missile: 2, untilSeconds: 14, hasHit: true },
    ]);
  });

  it("ends with one loss, and whose doing it was", () => {
    const moments = read(
      [
        at(50, {
          type: "launched",
          by: "one",
          missile: 1,
          weapon: "longRange",
        }),
        at(60, { type: "hit", on: "two", weapon: "longRange" }),
      ],
      { lost: ["foe"] },
    );

    expect(moments).toMatchObject([
      { type: "launch", hasHit: true },
      { type: "loss", on: "foe", by: "own", seconds: 60 },
    ]);
    expect(killsOf(moments)).toEqual([60]);
    // Nobody shot at who flies into the ground
    expect(read([], { lost: ["own"] })).toMatchObject([
      { type: "loss", on: "own", by: null },
    ]);
  });
});

const direct = (moments: readonly FlightMoment[], jets = JETS) =>
  directFlight({ moments, jets, endSeconds: 60 });

describe("the director", () => {
  it("films all of a flight, one angle after another", () => {
    const cuts = direct([]);
    const seconds = cuts.map((cut) => cut.seconds);

    expect(seconds[0]).toBe(0);
    expect(seconds).toEqual(seconds.toSorted((one, other) => one - other));
    expect(new Set(cuts.map(({ angle }) => angle)).size).toBeGreaterThan(2);
    expect(cuts.some(({ jet }) => jet === "foe")).toBe(true);
  });

  it("stays on the only jet that there is", () => {
    const cuts = direct([], JETS.slice(0, 1));

    expect(cuts.every(({ jet }) => jet === "own")).toBe(true);
  });

  it("is with a missile as it hits, whatever else is in the air", () => {
    const cuts = direct(
      read([
        at(20, {
          type: "launched",
          by: "two",
          missile: 7,
          weapon: "longRange",
        }),
        at(21, {
          type: "launched",
          by: "one",
          missile: 8,
          weapon: "longRange",
        }),
        at(26, { type: "missileEnded", missile: 8, hasHit: true }),
        at(30, { type: "missileEnded", missile: 7, hasHit: false }),
      ]),
    );

    expect(cuts[cutAt(cuts, 25.9)]).toMatchObject({ missile: 8, jet: "own" });
    expect(cuts[cutAt(cuts, 20.9)]!.missile).not.toBe(8);
  });
});

describe("the director among many", () => {
  it("goes on without those who are lost", () => {
    const jets: readonly FilmedJet[] = [
      ...JETS,
      { who: "jet3", callsign: "Third", team: "foe" },
      { who: "jet4", callsign: "Fourth", team: "friend" },
    ];
    const cuts = direct(
      read([
        at(5, { type: "downed", side: "one", by: "two" }),
        at(12, { type: "downed", side: "three", by: "four" }),
      ]),
      jets,
    );
    const later = cuts
      .filter(({ seconds }) => seconds > 14)
      .map(({ jet }) => jet);

    expect(new Set(later)).toEqual(new Set(["foe", "jet4"]));
  });

  it("films what the visitor did before what others did", () => {
    const cuts = direct(
      read([
        at(30, { type: "downed", side: "three", by: "two" }),
        at(31, { type: "downed", side: "four", by: "one" }),
      ]),
    );

    expect(cuts[cutAt(cuts, 31)]).toMatchObject({ jet: "own" });
  });

  it("sees a jet be shot down by a gun", () => {
    const cuts = direct(
      read([at(30, { type: "downed", side: "one", by: "two" })]),
    );

    expect(cuts[cutAt(cuts, 30)]).toMatchObject({
      angle: "cinematic",
      jet: "foe",
    });
  });
});
