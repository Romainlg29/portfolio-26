import { describe, expect, it } from "vitest";
import { staminaRows } from "@/dogfight/hud/paintFlight";

describe("staminaRows", () => {
  it("says nothing of a rested pilot", () => {
    expect(staminaRows({ stamina: 1 })).toEqual([]);
  });

  it("gives what is left", () => {
    expect(staminaRows({ stamina: 0.42 })).toEqual(["STAMINA 42%"]);
  });

  it("never goes under zero, even for a pilot who is out", () => {
    expect(staminaRows({ stamina: -1 })).toEqual(["STAMINA 0%"]);
    expect(staminaRows({ stamina: -0.002 })).toEqual(["STAMINA 0%"]);
  });
});
