import { describe, expect, it } from "vitest";
import { middleOf, Strain } from "@/dogfight/hud/Strain";

const after = (
  own: { loadFactor: number; stamina: number },
  seconds: number,
  strain = new Strain(),
): Strain => {
  for (let step = 0; step < seconds * 60; step += 1) {
    strain.advance(own, 1 / 60);
  }

  return strain;
};

describe("what a hard turn does to the sight", () => {
  it("leaves a rested pilot theirs", () => {
    expect(after({ loadFactor: 9, stamina: 0.9 }, 2).loss).toBe(0);
  });

  it("goes as the pilot tires, and is back once they ease off", () => {
    const strain = after({ loadFactor: 8, stamina: 0.1 }, 3);

    expect(strain.loss).toBeGreaterThan(0.7);
    expect(strain.isBlind).toBe(false);
    expect(after({ loadFactor: 1, stamina: 0.1 }, 3, strain).loss).toBeLessThan(
      0.02,
    );
  });

  it("is all gone while they are out, and comes back", () => {
    const strain = after({ loadFactor: 1, stamina: -0.8 }, 1);

    expect(strain.isBlind).toBe(true);
    expect(middleOf(strain.loss)).toBeGreaterThan(0.95);
    expect(after({ loadFactor: 1, stamina: 0.15 }, 1, strain).isBlind).toBe(
      false,
    );
  });

  it("goes red in a push", () => {
    expect(after({ loadFactor: -3.2, stamina: 1 }, 1).loss).toBeLessThan(-0.4);
  });
});
