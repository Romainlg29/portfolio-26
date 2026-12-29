import { beforeEach, describe, expect, it, vi } from "vitest";
import { Group, Mesh, MeshStandardMaterial } from "three";
import type { Board, BoardKey } from "@/deck/board";
import { readStep } from "@/deck/fightSteps";
import { LESSON_IDS } from "@/deck/lessons";
import {
  PAINTS,
  paintKeyId,
  pressLook,
  useLook,
  VISORS,
  visorKeyId,
  wornPaint,
  wornVisor,
} from "@/deck/useLook";
import { RANK_IDS, starsFor, useRecords } from "@/deck/useRecords";
import type { Step } from "@/deck/useStep";
import { paintAt, useDogfight } from "@/dogfight/combat/useDogfight";
import { readMessage } from "@/dogfight/net/messages";
import { coatOf } from "@/jet/Coat";
import { JetMaterial } from "@/jet/JetMaterial";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

/** Gives the visitor so many stars, three to a lesson. */
const earn = (stars: number): void => {
  const records = LESSON_IDS.map((id, index) => {
    const own = Math.min(Math.max(stars - index * 3, 0), 3);

    return [id, { points: 1000, stars: own }] as const;
  });

  useRecords.setState({
    records: new Map(records.filter(([, { stars: own }]) => own > 0)),
  });
};

const notesOn = (step: Step): readonly (string | undefined)[] =>
  readStep(step).keys.map(({ note }) => note);

const boardOf = (step: Step, isCompact: boolean): Board => {
  const { keys, ...page } = readStep(step);

  return {
    hero: null,
    lines: [],
    ...page,
    tabs: [],
    alert: null,
    entries: [],
    pilots: [],
    listens: null,
    isCompact,
    isSideways: false,
    isWorn: false,
    groups: [{ columns: keys.length, keys: keys as BoardKey[] }],
  };
};

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  useLook.setState(useLook.getInitialState());
  useDogfight.setState(useDogfight.getInitialState());
  earn(0);
});

describe("the locker", () => {
  it("gives a paint and a visor with each rank, and none before", () => {
    for (const [index, rank] of RANK_IDS.entries()) {
      const paint = PAINTS[index]!;
      const visor = VISORS[index]!;

      if (index > 0) {
        earn(starsFor(rank) - 1);
        pressLook(paintKeyId(paint));
        pressLook(visorKeyId(visor));
        expect([wornPaint(), wornVisor()]).not.toContain(paint);
      }

      earn(starsFor(rank));
      expect(pressLook(paintKeyId(paint))).toBe(true);
      expect(pressLook(visorKeyId(visor))).toBe(true);
      expect([wornPaint(), wornVisor()]).toEqual([paint, visor]);
    }

    expect(pressLook("step-school")).toBe(false);
  });

  it("says what is worn, and what the rest takes", () => {
    earn(8);
    pressLook(paintKeyId("ocean"));
    expect(notesOn("paints")).toEqual([
      "Put on",
      "Worn",
      "20 stars: Flight lead",
      "36 stars: Ace",
      "52 stars: Legend",
    ]);
  });

  it("has room on any screen, with and without all of it", () => {
    for (const stars of [0, 20, 60]) {
      earn(stars);
      for (const step of ["locker", "paints", "visors"] as const) {
        expectToFit(boardOf(step, false), FLYING_ROOM);
        expectToFit(boardOf(step, false), WORN_ROOM);
        expectToFit(boardOf(step, true), COMPACT_ROOM);
        expectToFit(boardOf(step, true), SIDEWAYS_ROOM);
      }
    }
  });
});

describe("the look of another pilot", () => {
  it("is what the server says, in a fight of two or of many", () => {
    const look = { paint: "ocean", rank: "ace" } as const;

    useDogfight.setState({
      opponent: { callsign: "Somebody", rating: 1500, look },
    });
    expect(paintAt(1)).toBe("ocean");

    useDogfight.setState({
      players: [
        { side: "one", team: "one", isBot: false, callsign: "A", look },
        { side: "two", team: "two", isBot: true, callsign: "B" },
      ],
    });
    expect([paintAt(0), paintAt(1)]).toEqual(["ocean", "grey"]);
  });

  it("is plain from a server that knows more or less than this page", () => {
    const lookIn = (look?: unknown) => {
      const message = readMessage(
        JSON.stringify({
          type: "matched",
          fight: 1,
          mode: "ranked",
          side: "one",
          opponent: { callsign: "Somebody", rating: 1500, look },
          isResumed: false,
          stepsPerSecond: 60,
          arenaMeters: 100,
        }),
      );

      return message?.type === "matched" ? message.opponent.look : null;
    };

    expect(lookIn()).toBeUndefined();
    expect(lookIn({ paint: "invisible", rank: "ace" })).toEqual({
      paint: "grey",
      rank: "cadet",
    });
  });
});

describe("a coat of paint", () => {
  it("is of one jet, and leaves the copies of its model as they are", () => {
    const skin = new JetMaterial(new MeshStandardMaterial(), true);
    const wheel = new JetMaterial(new MeshStandardMaterial(), false);
    const jets = [0, 1].map(() =>
      new Group().add(new Mesh(undefined, skin), new Mesh(undefined, wheel)),
    );
    const skinOf = (jet: Group) => (jet.children[0] as Mesh).material;

    for (const jet of jets) coatOf(jet).paint("ocean");
    expect(skinOf(jets[0]!)).not.toBe(skin);
    expect(skinOf(jets[0]!)).not.toBe(skinOf(jets[1]!));
    expect((jets[0]!.children[1] as Mesh).material).toBe(wheel);
    expect(coatOf(jets[0]!)).toBe(coatOf(jets[0]!));
  });
});
