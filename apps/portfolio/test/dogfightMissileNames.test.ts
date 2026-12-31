import { describe, expect, it } from "vitest";
import { describeMissile, nameMissile } from "@/dogfight/menu/film/filmWords";
import type { FlightMoment } from "@/dogfight/replay/flightMoments";
import type { FilmedJet } from "@/dogfight/replay/roster";

const launch = (moment: Partial<FlightMoment>): FlightMoment => ({
  type: "launch",
  seconds: 0,
  by: null,
  on: null,
  weapon: null,
  missile: null,
  untilSeconds: 0,
  hasHit: false,
  ...moment,
});

const jets: readonly FilmedJet[] = [
  { who: "own", callsign: "You", team: "own" },
  { who: "foe", callsign: "Viper", team: "foe" },
];
const moments = [
  launch({ missile: 1, by: "own", weapon: "longRange", seconds: 21 }),
  launch({ missile: 2, by: "foe", weapon: "shortRange", seconds: 65 }),
];

describe("the name of a missile", () => {
  it("is of whoever launched it, and says when", () => {
    expect(nameMissile(1, { jets, moments })).toBe("Your missile");
    expect(nameMissile(2, { jets, moments })).toBe("Viper's missile");
    expect(describeMissile(1, { moments })).toBe("Long range at 0:21");
    expect(describeMissile(2, { moments })).toBe("Short range at 1:05");
  });

  it("is a plain one while nobody knows whose it is", () => {
    expect(nameMissile(9, { jets, moments })).toBe("Missile");
    expect(nameMissile(null, { jets, moments })).toBe("Missile");
    expect(describeMissile(9, { moments })).toBeUndefined();
  });
});
