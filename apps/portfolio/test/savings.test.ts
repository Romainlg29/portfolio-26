import { describe, expect, it } from "vitest";
import { Savings } from "@/headset/Savings";

const DUE = 1000 / 72;
const MINUTE_FRAMES = 72 * 60;

const createHeadset = (count: number) => {
  const saved = Array.from({ length: count }, () => false);
  const battery = { isLow: false };
  const savings = new Savings(
    { frameRate: 72 } as XRSession,
    saved.map(
      (_isSaved, step) => (isSaved: boolean) => void (saved[step] = isSaved),
    ),
    () => battery.isLow,
  );
  let now = 0;
  const run = (frames: number, isLate: boolean): void => {
    for (let i = 0; i < frames; i += 1) {
      now += isLate && i % 2 === 0 ? DUE * 2 : DUE;
      savings.track(now);
    }
  };

  return { saved, savings, battery, run };
};

describe("what a headset saves", () => {
  it("is given back, the last first, once frames were smooth for a while", () => {
    const { saved, run } = createHeadset(3);

    run(1200, true);
    expect(saved).toStrictEqual([true, true, false]);
    run(MINUTE_FRAMES * 1.2, false);
    expect(saved).toStrictEqual([true, false, false]);
    run(MINUTE_FRAMES * 2.2, false);
    expect(saved).toStrictEqual([false, false, false]);
  });

  it("is a third of it on a low battery, however smooth it is", () => {
    const { saved, battery, run } = createHeadset(3);

    battery.isLow = true;
    run(MINUTE_FRAMES * 5, false);
    expect(saved).toStrictEqual([true, false, false]);
    battery.isLow = false;
    run(MINUTE_FRAMES * 5, false);
    expect(saved).toStrictEqual([false, false, false]);
  });
});
