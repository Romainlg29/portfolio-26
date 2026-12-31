import { describe, expect, it } from "vitest";
import {
  type ClipEdit,
  join,
  lengthOf,
  type Motion,
  partsOf,
  placeAt,
  split,
  trimmed,
  withLength,
  withView,
} from "@/dogfight/clips/clipEdit";
import { captionAt, captionsOf } from "@/dogfight/clips/clipWords";
import type { FlightMoment } from "@/dogfight/replay/flightMoments";
import type { FilmedJet } from "@/dogfight/replay/roster";
import { stripOf } from "@/dogfight/menu/clip/editing";

const LAST = 120;
const EDIT: ClipEdit = {
  fromSeconds: 50,
  untilSeconds: 60,
  cuts: [{ shot: "chase", jet: "own", missile: null, pose: null, seconds: 0 }],
  kills: [20, 56],
  title: "Against Rookie",
};
const MOTIONS: readonly Motion[] = ["none", "kills", "all"];

describe("the length of a clip", () => {
  it("is longer than what it shows where it is slow", () => {
    expect(lengthOf(EDIT, "none")).toBe(10);
    // 1.6 s of it at 0.35 of the speed
    expect(lengthOf(EDIT, "kills")).toBeCloseTo(8.4 + 1.6 / 0.35);
    expect(lengthOf(EDIT, "all")).toBe(20);
  });

  it("counts a slow part once where two kills are near", () => {
    const near = { ...EDIT, kills: [55, 55.5] };

    expect(lengthOf(near, "kills")).toBeCloseTo(7.9 + 2.1 / 0.35);
  });

  it.each(MOTIONS)("is as chosen, with the kill in it: %s", (motion) => {
    for (const seconds of [5, 10, 15, 30]) {
      const edit = withLength(EDIT, motion, seconds, LAST);

      expect(lengthOf(edit, motion)).toBeCloseTo(seconds, 3);
      expect(edit.fromSeconds).toBeLessThan(56);
      expect(edit.untilSeconds).toBeGreaterThan(56);
    }
  });

  it("is that of the flight where that is shorter", () => {
    const edit = withLength(EDIT, "none", 30, 22);

    expect(edit).toMatchObject({ fromSeconds: 0, untilSeconds: 22 });
  });

  it("stays within the flight as an end is pulled, and within its most", () => {
    const limits = { lastSeconds: LAST, motion: "none" } as const;

    expect(trimmed(EDIT, "untilSeconds", 500, limits).untilSeconds).toBe(110);
    expect(trimmed(EDIT, "fromSeconds", -5, limits).fromSeconds).toBe(0);
    expect(trimmed(EDIT, "fromSeconds", 70, limits).fromSeconds).toBe(59);
    expect(
      trimmed(EDIT, "untilSeconds", 500, { ...limits, motion: "all" })
        .untilSeconds,
    ).toBe(80);
  });

  it("is on a strip that has room on both sides, as far as there is any", () => {
    expect(stripOf(EDIT, LAST)).toEqual({ from: 45, until: 65 });
    expect(stripOf(EDIT, 61)).toEqual({ from: 41, until: 61 });
    expect(stripOf(EDIT, 12)).toEqual({ from: 0, until: 12 });
  });
});

describe("the views of a clip", () => {
  const shots = ({ cuts }: ClipEdit) => cuts.map(({ shot }) => shot);

  it("are changed one by one between two cuts", () => {
    const edit = withView(split(EDIT, 55), 57, { shot: "tail" });

    expect(shots(edit)).toEqual(["chase", "tail"]);
    expect(placeAt(edit.cuts, 54.9)).toBe(0);
    expect(placeAt(edit.cuts, 55)).toBe(1);
    expect(partsOf(edit)).toMatchObject([
      { from: 50, until: 55 },
      { from: 55, until: 60 },
    ]);
  });

  it("have no cut right beside another one, or outside of the clip", () => {
    const edit = split(EDIT, 55);

    expect(split(edit, 55.1)).toBe(edit);
    expect(split(edit, 49)).toBe(edit);
    expect(split(edit, 59.9)).toBe(edit);
  });

  it("become one again, with the view that was on", () => {
    const edit = withView(split(EDIT, 55), 57, { shot: "tail" });
    const last = join(edit, 57);
    const first = join(edit, 52);

    expect(shots(last)).toEqual(["tail"]);
    expect(last.cuts[0]!.seconds).toBe(0);
    expect(shots(first)).toEqual(["chase"]);
    expect(join(EDIT, 52)).toBe(EDIT);
  });
});

describe("the words of a clip", () => {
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
  const all = { hasTitle: true, hasKills: true, motion: "none" } as const;

  it("are its title, and then the kill as it happens", () => {
    const captions = captionsOf(EDIT, all, flight);

    expect(captionAt(captions, 0)).toMatchObject({
      words: "Against Rookie",
      share: 1,
    });
    expect(captionAt(captions, 4)).toBeNull();
    expect(captionAt(captions, 8)).toEqual({
      words: "Rookie shot down",
      over: "Gun",
      share: 1,
    });
  });

  it("are not there where they are switched off, or empty", () => {
    const none = { ...all, hasTitle: false, hasKills: false };

    expect(captionsOf(EDIT, none, flight)).toEqual([]);
    expect(
      captionsOf({ ...EDIT, title: " " }, { ...all, hasKills: false }, flight),
    ).toEqual([]);
  });

  it("say who was shot down by whom, for somebody who did not fly", () => {
    const wordsOf = (loss: Partial<FlightMoment>) =>
      captionsOf({ ...EDIT, title: "" }, all, {
        ...flight,
        moments: [{ ...LOSS, ...loss }],
      })[0]!.words;

    expect(wordsOf({ by: "foe", on: "own" })).toBe("Shot down by Rookie");
    expect(wordsOf({ by: null })).toBe("Rookie went down");
  });
});
