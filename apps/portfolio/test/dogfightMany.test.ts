import { describe, expect, it, vi } from "vitest";
import { Combat } from "@/dogfight/combat/Combat";
import { NO_DAMAGE } from "@/dogfight/combat/parts";
import { placeOf, SEATS, seatAt, seatOf } from "@/dogfight/combat/seats";
import type { Rules } from "@/dogfight/flight/Rules";
import { PilotInput } from "@/dogfight/input/PilotInput";
import {
  type Matched,
  type PilotMessage,
  type Side,
  SIDES,
  type View,
} from "@/dogfight/net/messages";
import { seenFrom } from "@/dogfight/replay/seenFrom";

const FRAME = 1 / 60;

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

/** What a pilot of side three is told: the target first, then the others. */
const viewOf = (
  step: number,
  target: number,
  jets: readonly { id: number; x: number; isFriend?: boolean }[],
  fallen: View["fallen"] = null,
): View => {
  const foe = jets.find(({ id }) => id === target);

  return {
    type: "view",
    fight: 7,
    step,
    phase: "live",
    seconds: 300,
    sky: "day",
    windSeed: null,
    you: {
      ...jetAt(0),
      acknowledged: 0,
      fuelKilograms: 4000,
      stores: {},
      rounds: 0,
      weapon: "aam_long_range",
      rates: [0, 0, 0],
    },
    foe: foe ? jetAt(foe.x) : null,
    others: jets
      .filter((jet) => jet !== foe)
      .map(({ id, x, isFriend = false }) => ({ ...jetAt(x), id, isFriend })),
    fallen,
    missiles: [],
    sensors: {
      tracks: [],
      targetId: target,
      missileWarnings: [],
      radarWarnings: [],
    },
  } as unknown as View;
};

const beginFight = () => {
  const sent: PilotMessage[] = [];
  const rules = {
    hang: () => {},
    step: () => {},
    reach: () => null,
    airfields: () => [],
    groundHeight: () => 0,
  } as unknown as Rules;
  const combat = new Combat(
    rules,
    { send: (message) => sent.push(message), close: () => {} },
    new PilotInput([]),
  );

  vi.spyOn(combat.own, "correct").mockImplementation(() => {});
  vi.spyOn(combat.own, "step").mockReturnValue(1);
  vi.spyOn(combat.own, "show").mockImplementation(() => {});
  vi.spyOn(combat.launchReach, "advance").mockImplementation(() => {});
  combat.begin(
    {
      type: "matched",
      fight: 7,
      side: "three",
      battle: "dogfight",
      arenaMeters: 20_000,
      isResumed: false,
      players: SIDES.slice(0, 4).map((side) => ({
        side,
        team: side,
        isBot: true,
        callsign: side,
      })),
    } as unknown as Matched,
    { assignment: {}, arePylonsFitted: false },
  );

  return { combat, sent };
};

describe("the seats of a fight", () => {
  it("gives each side one of its own, whoever the visitor is", () => {
    for (const own of SIDES) {
      const seats = SIDES.map((side) => seatOf(side, own));

      expect(new Set(seats)).toEqual(new Set(SEATS));
      expect(seatOf(own, own)).toBe("own");
      expect(seats.map((seat) => placeOf(seat, own))).toEqual(
        SIDES.map((_side, place) => place),
      );
    }
  });

  it("has the other of two be the foe on either side", () => {
    expect(seatAt(1, "one")).toBe("foe");
    expect(seatAt(0, "two")).toBe("foe");
  });

  it("tells a replay by the side of the last fight, also one among many", () => {
    const tell = (by: Side, flown: Side, known: Side) => {
      const event = seenFrom({ type: "decoyReleased", by }, flown, known);

      return event.type === "decoyReleased" ? seatOf(event.by, known) : null;
    };

    expect(tell("one", "one", "three")).toBe("own");
    expect(tell("two", "one", "three")).toBe("foe");
    expect(tell("two", "two", "one")).toBe("own");
  });
});

describe("the other jets", () => {
  it("stay in their seats when the pilot goes for another one", () => {
    const { combat } = beginFight();
    const jets = [
      { id: 0, x: 1000 },
      { id: 3, x: -2000 },
    ];
    const places = () =>
      (["foe", "jet3", "jet4"] as const).map((who) =>
        combat.shown[who].isSeen
          ? Math.round(combat.shown[who].position.x)
          : null,
      );

    combat.take(viewOf(1, 0, jets));
    combat.advance(FRAME);
    expect(places()).toEqual([1000, null, -2000]);

    combat.take(viewOf(4, 3, jets));
    combat.advance(FRAME);
    expect(places()).toEqual([1000, null, -2000]);
    expect(combat.seatOf("four")).toBe("jet4");
  });
});

const JETS = [
  { id: 0, x: 500 },
  { id: 1, x: 9000, isFriend: true },
  { id: 3, x: -2000 },
];
const loseOne = () => {
  const fight = beginFight();

  fight.combat.take(viewOf(1, 0, JETS));
  fight.combat.advance(FRAME);
  fight.combat.take(viewOf(4, 0, JETS, "shotDown"));

  return fight;
};

describe("a pilot who is lost", () => {
  it("looks at where it ended, and then watches a friend in its place", () => {
    const { combat } = loseOne();

    combat.advance(1);
    expect(combat.isOut).toBe(true);
    expect(combat.spectator.watched).toBeNull();
    expect(combat.shown.own.isSeen).toBe(false);

    combat.advance(4);
    expect(combat.spectator.watched).toBe("jet3");
    expect(Math.round(combat.shown.own.position.x)).toBe(9000);
    expect(combat.shown.own.isSeen).toBe(true);
    expect(combat.shown.jet3.isSeen).toBe(false);
    expect(combat.seatOf("two")).toBe("own");
  });

  it("goes on to the next one by a press, and flies nothing any more", () => {
    const { combat, sent } = loseOne();

    combat.advance(5);

    const before = sent.length;

    combat.act("launch");
    combat.advance(FRAME);
    expect(combat.spectator.watched).toBe("jet4");
    combat.act("launch");
    combat.advance(FRAME);
    expect(combat.spectator.watched).toBe("foe");
    expect(sent).toHaveLength(before);
  });

  it("goes to another one once whom it watched is lost too", () => {
    const { combat } = loseOne();

    combat.advance(5);
    combat.take(
      viewOf(
        8,
        0,
        JETS.filter(({ id }) => id !== 1),
        "shotDown",
      ),
    );
    combat.advance(FRAME);
    expect(combat.spectator.watched).toBe("jet3");
    expect(combat.shown.own.isSeen).toBe(false);

    combat.advance(3);
    expect(combat.spectator.watched).not.toBe("jet3");
    expect(combat.shown.own.isSeen).toBe(true);
  });

  it("is back in the seat to read how it went", () => {
    const { combat } = loseOne();

    combat.advance(5);
    combat.end(false);
    expect(combat.isOut).toBe(false);
    expect(combat.spectator.watched).toBeNull();
    expect(Math.round(combat.shown.own.position.x)).toBe(0);
  });
});
