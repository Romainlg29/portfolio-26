import { Color, type HSL } from "three";
import { describe, expect, it } from "vitest";
import { FLAME_COLORS } from "@/hangar/flameColors";

/** What is seen of the fire off the flame itself. */
const LIT = ["light", "mouth", "onLip", "inFloor", "steam", "dust"] as const;

const hueOf = (part: keyof typeof FLAME_COLORS): number => {
  const [red, green, blue] = FLAME_COLORS[part];
  // Some have less than none of what AgX would grey them with
  const color = new Color(red, Math.max(0, green), blue);

  return color.getHSL({} as HSL).h * 360;
};

describe("the flame's colours", () => {
  it("are blue where it leaves the nozzle, and pink where it ends", () => {
    const [red, green, blue] = FLAME_COLORS.root;

    expect(blue).toBeGreaterThan(Math.max(red, green) * 2);
    expect(hueOf("end")).toBeGreaterThan(270);
    expect(hueOf("end")).toBeLessThan(330);
  });

  it.each(LIT)("have the %s in the hue the flame ends in", (part) => {
    expect(Math.abs(hueOf(part) - hueOf("end"))).toBeLessThan(35);
  });
});
