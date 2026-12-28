import { describe, expect, it } from "vitest";
import { Extras } from "@/dogfight/scene/Extras";
import { PictureScale } from "@/dogfight/scene/PictureScale";

const SMOOTH = 1000 / 60;

/** Draws for some seconds, and counts how often they came or went. */
const draw = (
  extras: Extras,
  seconds: number,
  timeOf: (isOn: boolean) => number,
  isSharp = true,
): number => {
  let turns = 0;

  for (let passed = 0; passed < seconds * 1000;) {
    const milliseconds = timeOf(extras.isOn);

    turns += Number(extras.add(milliseconds, isSharp));
    passed += milliseconds;
  }

  return turns;
};

describe("what the picture can do without", () => {
  it("comes once the frames have kept up", () => {
    const extras = new Extras();

    draw(extras, 1, () => SMOOTH);
    expect(extras.isOn).toBe(false);
    draw(extras, 3, () => SMOOTH);
    expect(extras.isOn).toBe(true);
  });

  it("never comes where they do not", () => {
    const extras = new Extras();

    expect(draw(extras, 300, () => 21)).toBe(0);
  });

  it("does not come while the picture is coarser than it could be", () => {
    const extras = new Extras();

    expect(draw(extras, 300, () => SMOOTH, false)).toBe(0);
  });

  it("goes before the picture would get coarser", () => {
    const extras = new Extras();
    const picture = new PictureScale();

    draw(extras, 5, () => SMOOTH);
    for (let i = 0; i < 89 && extras.isOn; i += 1) {
      extras.add(25, true);
      picture.add(25);
    }

    expect(extras.isOn).toBe(false);
    expect(picture.scale).toBe(1);
  });

  it("comes back once at most, and only after a minute", () => {
    const extras = new Extras();
    const isTooMuch = (isOn: boolean) => (isOn ? 24 : SMOOTH);

    draw(extras, 10, isTooMuch);
    expect(extras.isOn).toBe(false);
    expect(draw(extras, 40, isTooMuch)).toBe(0);
    // There and gone again, and never more
    expect(draw(extras, 600, isTooMuch)).toBe(2);
    expect(extras.isOn).toBe(false);
  });

  it("stays through one frame that was held up", () => {
    const extras = new Extras();

    draw(extras, 5, () => SMOOTH);
    for (let i = 0; i < 600; i += 1) extras.add(i % 60 ? SMOOTH : 200, true);
    expect(extras.isOn).toBe(true);
  });

  it("takes no notice of a page that was not shown", () => {
    const extras = new Extras();

    draw(extras, 5, () => SMOOTH);
    for (let i = 0; i < 600; i += 1) extras.add(5000, true);
    expect(extras.isOn).toBe(true);
  });
});
