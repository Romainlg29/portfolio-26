import { describe, expect, it } from "vitest";
import { Extras } from "@/dogfight/scene/Extras";
import { PictureScale } from "@/quality/PictureScale";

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
    const milliseconds = timeOf(extras.level > 0);

    turns += Number(extras.add(milliseconds, isSharp));
    passed += milliseconds;
  }

  return turns;
};

describe("what the picture can do without", () => {
  it("comes once the frames have kept up", () => {
    const extras = new Extras(0, 1);

    draw(extras, 1, () => SMOOTH);
    expect(extras.level > 0).toBe(false);
    draw(extras, 3, () => SMOOTH);
    expect(extras.level > 0).toBe(true);
  });

  it("never comes where they do not", () => {
    const extras = new Extras(0, 1);
    let frame = 0;

    // 21 ms each, as a 60 Hz screen gives them: every fourth is a step late
    expect(
      draw(extras, 300, () => ((frame += 1) % 4 ? SMOOTH : 2 * SMOOTH)),
    ).toBe(0);
  });

  it("does not come while the picture is coarser than it could be", () => {
    const extras = new Extras(0, 1);

    expect(draw(extras, 300, () => SMOOTH, false)).toBe(0);
  });

  it("goes before the picture would get coarser", () => {
    const extras = new Extras(0, 1);
    const picture = new PictureScale();

    draw(extras, 5, () => SMOOTH);
    for (let i = 0; i < 89 && extras.level > 0; i += 1) {
      extras.add(25, true);
      picture.add(25);
    }

    expect(extras.level > 0).toBe(false);
    expect(picture.scale).toBe(1);
  });

  it("comes back once at most, and only after a minute", () => {
    const extras = new Extras(0, 1);
    const isTooMuch = (isOn: boolean) => (isOn ? 24 : SMOOTH);

    draw(extras, 10, isTooMuch);
    expect(extras.level > 0).toBe(false);
    expect(draw(extras, 40, isTooMuch)).toBe(0);
    // There and gone again, and never more
    expect(draw(extras, 600, isTooMuch)).toBe(2);
    expect(extras.level > 0).toBe(false);
  });

  it("stays through one frame that was held up", () => {
    const extras = new Extras(0, 1);

    draw(extras, 5, () => SMOOTH);
    for (let i = 0; i < 600; i += 1) extras.add(i % 60 ? SMOOTH : 200, true);
    expect(extras.level > 0).toBe(true);
  });

  it("takes no notice of a page that was not shown", () => {
    const extras = new Extras(0, 1);

    draw(extras, 5, () => SMOOTH);
    for (let i = 0; i < 600; i += 1) extras.add(5000, true);
    expect(extras.level > 0).toBe(true);
  });
});

describe("what late is for a screen", () => {
  it.each([48, 50, 60, 75, 120, 144])(
    "comes and stays on a screen of %i Hz that misses no frame",
    (hertz) => {
      const extras = new Extras(0, 1);

      expect(draw(extras, 300, () => 1000 / hertz)).toBe(1);
      expect(extras.level > 0).toBe(true);
    },
  );

  it.each([48, 50, 60])(
    "never comes on a screen of %i Hz that misses every third frame",
    (hertz) => {
      const extras = new Extras(0, 1);
      let frame = 0;

      // A missed frame is shown for one step of the screen more
      const timeOf = () => ((frame += 1) % 3 ? 1 : 2) * (1000 / hertz);

      expect(draw(extras, 300, timeOf)).toBe(0);
    },
  );

  it.each([60, 75, 90])(
    "never comes on a screen of %i Hz that misses every other frame",
    (hertz) => {
      const extras = new Extras(0, 1);

      expect(draw(extras, 300, () => 2000 / hertz)).toBe(0);
    },
  );

  it("goes on a slow screen too, once frames are missed", () => {
    const extras = new Extras(0, 1);
    let frame = 0;

    draw(extras, 5, () => 20);
    expect(extras.level > 0).toBe(true);
    draw(extras, 3, () => ((frame += 1) % 4 ? 20 : 40));
    expect(extras.level > 0).toBe(false);
  });

  it("takes 50 frames a second for slow on a screen that showed more", () => {
    const extras = new Extras(0, 1);

    draw(extras, 5, () => 10);
    expect(extras.level > 0).toBe(true);
    draw(extras, 3, () => 20);
    expect(extras.level > 0).toBe(false);
    expect(draw(extras, 300, () => 20)).toBe(0);
  });
});

describe("one extra after the other", () => {
  it("has all of them come on a device that began with none", () => {
    const extras = new Extras(0, 4);

    expect(draw(extras, 30, () => SMOOTH)).toBe(4);
    expect(extras.level).toBe(4);
    expect(extras.isSettled).toBe(true);
  });

  it("gives up only the last one where that is enough", () => {
    const extras = new Extras(3, 4);

    for (let i = 0; i < 60 * 30; i += 1) {
      extras.add(extras.level > 2 ? 24 : SMOOTH, true);
    }
    expect(extras.level).toBe(2);
  });

  it("gives up all at once where frames are far too late", () => {
    const extras = new Extras(3, 4);

    expect(draw(extras, 4, () => 1000 / 30)).toBe(1);
    expect(extras.level).toBe(0);
  });

  it("settles, however each of them turns out", () => {
    const extras = new Extras(3, 4);

    draw(extras, 3000, (isOn) => (isOn ? 24 : SMOOTH));
    expect(draw(extras, 600, () => SMOOTH)).toBe(0);
    expect(extras.isSettled).toBe(true);
  });

  it("has none on a low battery, and the first ones after it", () => {
    const extras = new Extras(2, 4);

    draw(extras, 10, () => SMOOTH);
    extras.spare(true);
    expect(draw(extras, 300, () => SMOOTH)).toBe(0);
    expect(extras.level).toBe(0);
    extras.spare(false);
    expect(extras.level).toBe(2);
    draw(extras, 10, () => SMOOTH);
    expect(extras.level).toBe(4);
  });
});
