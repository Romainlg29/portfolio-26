import { describe, expect, it } from "vitest";
import { Extras } from "@/dogfight/scene/Extras";
import { Upkeep } from "@/dogfight/scene/Upkeep";
import { firstPlaceOf, PictureScale } from "@/quality/PictureScale";

const SMOOTH = 1000 / 60;
const FINEST = 2;

/** A phone that is trusted with little at first. */
const createPhone = () =>
  new Upkeep(new Extras(0, 4), new PictureScale(firstPlaceOf(FINEST, 1.25)));

const draw = (
  upkeep: Upkeep,
  seconds: number,
  timeOf: (upkeep: Upkeep) => number,
): void => {
  for (let passed = 0; passed < seconds * 1000;) {
    const milliseconds = timeOf(upkeep);

    upkeep.add(milliseconds);
    passed += milliseconds;
  }
};

describe("where a picture begins", () => {
  it.each([
    [2, 2, 1],
    [2, 1.5, 0.72],
    [2, 1.25, 0.6],
    [1, 1.25, 1],
  ])("of %f pixels at most, trusted with %f", (finest, trusted, scale) => {
    expect(new PictureScale(firstPlaceOf(finest, trusted)).scale).toBe(scale);
  });
});

describe("what a device is given", () => {
  it("is all that a computer has, on a quick phone", () => {
    const phone = createPhone();

    draw(phone, 180, () => SMOOTH);
    expect(phone.extras.level).toBe(4);
    expect(phone.picture.scale).toBe(1);
  });

  it("is as little as before on a phone held to 30 frames a second", () => {
    const phone = createPhone();
    const { scale } = phone.picture;

    draw(phone, 600, () => 1000 / 30);
    expect(phone.extras.level).toBe(0);
    expect(phone.picture.scale).toBe(scale);
  });

  it("loses its sharpness before its effects once a phone is hot", () => {
    const phone = createPhone();

    draw(phone, 180, () => SMOOTH);
    draw(phone, 10, ({ picture }) =>
      picture.isRaised ? 25 * picture.scale : SMOOTH,
    );
    expect(phone.picture.scale).toBeLessThan(1);
    expect(phone.extras.level).toBe(4);
  });

  it("loses its effects before a computer's picture gets coarser", () => {
    const computer = new Upkeep(new Extras(3, 4), new PictureScale());

    draw(computer, 20, ({ extras }) => (extras.level > 0 ? 24 : SMOOTH));
    expect(computer.extras.level).toBe(0);
    expect(computer.picture.scale).toBe(1);
  });

  it("gets coarser where that is not enough", () => {
    const computer = new Upkeep(new Extras(3, 4), new PictureScale());

    draw(computer, 20, ({ picture }) =>
      Math.max(30 * picture.scale ** 2, SMOOTH),
    );
    expect(computer.extras.level).toBe(0);
    expect(computer.picture.scale).toBeLessThan(1);
  });
});
