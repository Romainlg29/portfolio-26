import { describe, expect, it } from "vitest";
import { Breathing } from "@/dogfight/sound/Breathing";

/** The loudest, and how many breaths, in twenty seconds. */
const heardAt = (stamina: number): { loudest: number; breaths: number } => {
  const breathing = new Breathing();
  let loudest = 0;
  let breaths = 0;
  let wasIn = false;

  for (let step = 0; step < 20 * 30; step += 1) {
    const { level, hertz } = breathing.advance({ stamina }, 1 / 30);
    const isIn = level > 0 && hertz > 1000;

    loudest = Math.max(loudest, level);
    if (isIn && !wasIn) breaths += 1;
    wasIn = isIn;
  }

  return { loudest, breaths };
};

describe("how a pilot breathes", () => {
  it("is not heard from one who is rested, or has fainted", () => {
    expect(heardAt(1).loudest).toBe(0);
    expect(heardAt(-0.5).loudest).toBe(0);
  });

  it("grows faster and louder as they tire", () => {
    const tired = heardAt(0.6);
    const spent = heardAt(0.05);

    expect(tired.loudest).toBeGreaterThan(0);
    expect(spent.loudest).toBeGreaterThan(tired.loudest);
    expect(spent.breaths).toBeGreaterThan(tired.breaths * 1.5);
  });
});
