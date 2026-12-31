import { describe, expect, it } from "vitest";
import {
  type ClipEdit,
  type ClipPart,
  type ClipSpeed,
  elapsedAt,
  lengthOf,
  placeAt,
  pulledTo,
  repeated,
  split,
  startOf,
  trimmed,
  withLength,
  without,
  withPart,
} from "@/dogfight/clips/clipEdit";
import {
  addText,
  type ClipText,
  killTexts,
  moveText,
  spanOf,
  textsAt,
  titleText,
} from "@/dogfight/clips/clipTexts";
import type { FlightMoment } from "@/dogfight/replay/flightMoments";
import type { FilmedJet } from "@/dogfight/replay/roster";

const LAST = 120;
const SLOW = 1.6 / 0.35;
const PART: ClipPart = {
  id: 1,
  shot: "chase",
  jet: "own",
  missile: null,
  pose: null,
  fromSeconds: 50,
  untilSeconds: 60,
  speed: "kills",
};
const EDIT: ClipEdit = {
  parts: [PART],
  texts: [],
  format: { shape: "wide", isFine: false, hasSound: true, hasAddress: true },
  kills: [20, 56],
};
const LOOK = {
  face: "clean",
  color: "#ffffff",
  entrance: "fade",
  size: 1,
  x: 0.5,
  y: 0.8,
} as const;

const withSpeed = (speed: ClipSpeed): ClipEdit => ({
  ...EDIT,
  parts: [{ ...PART, speed }],
});

describe("the length of a clip", () => {
  it("is longer than what it shows where it is slow", () => {
    expect(lengthOf(withSpeed(1))).toBe(10);
    // 1.6 s of it at 0.35 of the speed
    expect(lengthOf(EDIT)).toBeCloseTo(8.4 + SLOW);
    expect(lengthOf(withSpeed(0.5))).toBe(20);
    expect(lengthOf(withSpeed(2))).toBe(5);
  });

  it("counts a slow part once where two kills are near", () => {
    expect(lengthOf({ ...EDIT, kills: [55, 55.5] })).toBeCloseTo(
      7.9 + 2.1 / 0.35,
    );
  });

  it.each(["kills", 0.5, 1, 2] as const)(
    "is as chosen, with the kill in it: %s",
    (speed) => {
      for (const seconds of [5, 10, 15, 30]) {
        const edit = withLength(withSpeed(speed), 0, seconds, LAST);
        const [part] = edit.parts;

        expect(lengthOf(edit)).toBeCloseTo(seconds, 3);
        expect(part!.fromSeconds).toBeLessThan(56);
        expect(part!.untilSeconds).toBeGreaterThan(56);
      }
    },
  );

  it("is reached by one part, whatever the others are", () => {
    const edit = split(EDIT, { place: 0, seconds: 53 });

    expect(lengthOf(withLength(edit, 1, 15, LAST))).toBeCloseTo(15, 3);
  });

  it("is never more than a phone can keep", () => {
    const long = withPart(withLength(withSpeed(1), 0, 40, LAST), 0, {
      speed: 0.25,
    });

    expect(lengthOf(long)).toBeCloseTo(60, 3);
  });
});

describe("the parts of a clip", () => {
  const two = split(EDIT, { place: 0, seconds: 53 });

  it("tell where each moment is, there and back", () => {
    for (const elapsed of [0, 2, 3.5, 7, 9, 12]) {
      expect(elapsedAt(two, placeAt(two, elapsed))).toBeCloseTo(elapsed, 4);
    }
    expect(placeAt(two, 2.9).place).toBe(0);
    expect(placeAt(two, 3.1).place).toBe(1);
  });

  it("are as long together as before they were cut", () => {
    expect(two.parts).toMatchObject([
      { id: 1, fromSeconds: 50, untilSeconds: 53 },
      { id: 2, fromSeconds: 53, untilSeconds: 60 },
    ]);
    expect(lengthOf(two)).toBeCloseTo(lengthOf(EDIT));
    expect(split(EDIT, { place: 0, seconds: 50.1 })).toBe(EDIT);
  });

  it("are trimmed each by itself, within the flight", () => {
    const trim = (seconds: number, end: "fromSeconds" | "untilSeconds") =>
      trimmed(two, 1, { end, seconds }, 61).parts[1]!;

    expect(trim(51, "fromSeconds").fromSeconds).toBe(51);
    expect(trim(70, "fromSeconds").fromSeconds).toBe(59.5);
    expect(trim(70, "untilSeconds").untilSeconds).toBe(61);
    expect(trim(51, "untilSeconds").untilSeconds).toBe(53.5);
  });

  it("follow the hand that pulls them, where they are slow as well", () => {
    const limits = { kills: EDIT.kills, lastSeconds: LAST };

    expect(pulledTo(PART, "fromSeconds", -2, limits)).toBeCloseTo(48);
    expect(
      pulledTo({ ...PART, fromSeconds: 56 }, "fromSeconds", 0.5, limits),
    ).toBeCloseTo(56 + 0.5 * 0.35);
  });

  it("are shown once more, and taken away, but for the last", () => {
    const again = repeated(two, 0);

    expect(again.parts.map(({ fromSeconds }) => fromSeconds)).toEqual([
      50, 50, 53,
    ]);
    expect(new Set(again.parts.map(({ id }) => id)).size).toBe(3);
    expect(startOf(again, 2)).toBeCloseTo(6);
    expect(without(two, 0).parts).toMatchObject([{ id: 2 }]);
    expect(without(EDIT, 0)).toBe(EDIT);
  });
});

const LOSS: FlightMoment = {
  type: "loss",
  seconds: 56,
  untilSeconds: 56,
  by: "own",
  on: "foe",
  weapon: "gun",
  hasHit: false,
  missile: null,
};
const JETS = [
  { who: "own", callsign: "You", team: "own" },
  { who: "foe", callsign: "Rookie", team: "foe" },
] as unknown as readonly FilmedJet[];
const flight = { moments: [LOSS], jets: JETS };
const title = titleText(PART, "Against Rookie", LOOK);
const [kill] = killTexts(EDIT, PART, flight, LOOK);
const written: ClipEdit = { ...EDIT, texts: [title, kill!] };
const wordsAt = (edit: ClipEdit, elapsed: number): readonly string[] =>
  textsAt(edit, elapsed).map(({ text }) => text.words);

describe("the words of a clip", () => {
  it("are its title, and then the kill as it happens", () => {
    expect(wordsAt(written, 0)).toEqual(["Against Rookie"]);
    expect(wordsAt(written, 4)).toEqual([]);
    expect(wordsAt(written, 10)).toEqual(["Rookie shot down"]);
    expect(kill!.over).toBe("Gun");
  });

  it("go with the part that they are on", () => {
    const later = trimmed(
      written,
      0,
      { end: "fromSeconds", seconds: 52 },
      LAST,
    );
    const two = split(written, { place: 0, seconds: 53 });

    // The title is still at its start, and the kill where it was
    expect(spanOf(later, later.texts[0]!)!.from).toBe(0);
    expect(spanOf(later, later.texts[1]!)!.from).toBeCloseTo(
      spanOf(written, kill!)!.from - 2,
    );
    expect(two.texts.map(({ part }) => part)).toEqual([1, 2]);
    expect(without(two, 1).texts).toEqual([title]);
  });

  it("tell of no kill that was cut out", () => {
    const short = trimmed(
      written,
      0,
      { end: "untilSeconds", seconds: 54 },
      LAST,
    );

    expect(spanOf(short, kill!)).toBeNull();
  });
});

describe("words that are changed", () => {
  it("are moved to another moment, and written anew", () => {
    const moved = moveText(written, kill!.id, 2);
    const { edit, id } = addText(written, 3.5, LOOK);
    const find = (from: ClipEdit, wanted: number): ClipText =>
      from.texts.find((one) => one.id === wanted)!;

    expect(spanOf(moved, find(moved, kill!.id))!.from).toBeCloseTo(2, 4);
    expect(spanOf(edit, find(edit, id))!.from).toBeCloseTo(3.5, 4);
    expect(new Set(edit.texts.map((one) => one.id)).size).toBe(3);
  });

  it("say who was shot down by whom, for somebody who did not fly", () => {
    const wordsOf = (loss: Partial<FlightMoment>) =>
      killTexts(
        EDIT,
        PART,
        { ...flight, moments: [{ ...LOSS, ...loss }] },
        LOOK,
      )[0]!.words;

    expect(wordsOf({ by: "foe", on: "own" })).toBe("Shot down by Rookie");
    expect(wordsOf({ by: null })).toBe("Rookie went down");
  });
});
