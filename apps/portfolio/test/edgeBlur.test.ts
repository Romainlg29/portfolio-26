import { describe, expect, it } from "vitest";
import { blurEdges } from "@/headset/edgeBlur";
import { Savings } from "@/headset/Savings";

const DUE = 1000 / 72;

const createBlur = () => {
  const steps: number[] = [];
  const blur = new Savings(
    { frameRate: 72 } as XRSession,
    blurEdges({
      xr: { setFoveation: (share: number) => steps.push(share) },
    } as never),
  );
  let now = 0;
  const run = (frames: number, isLate: (frame: number) => boolean) => {
    for (let i = 0; i < frames; i += 1) {
      now += isLate(i) ? DUE * 2 : DUE;
      blur.track(now);
    }
  };

  return { steps, run };
};

describe("the edges of a headset's picture", () => {
  it("stay sharp while frames are in time, and through a hitch", () => {
    const { steps, run } = createBlur();

    run(2000, (frame) => frame % 100 === 0);
    expect(steps).toHaveLength(1);
    expect(steps[0]).toBeLessThan(0.5);
  });

  it("stay sharp while what is new is still being made", () => {
    const { steps, run } = createBlur();

    run(200, () => true);
    run(2000, () => false);
    expect(steps).toHaveLength(1);
  });

  it("stay sharp while land loads for a moment", () => {
    const { steps, run } = createBlur();

    run(400, () => false);
    run(140, () => true);
    run(2000, () => false);
    expect(steps).toHaveLength(1);
  });

  it("are drawn coarser, step by step, while frames are late", () => {
    const { steps, run } = createBlur();

    run(1300, (frame) => frame % 2 === 0);
    expect(steps).toHaveLength(3);
    expect(steps.at(-1)).toBe(1);
    expect(steps).toStrictEqual(steps.toSorted((left, right) => left - right));
    // It helped, and stays so
    run(3000, () => false);
    expect(steps).toHaveLength(3);
  });

  it("are as sharp as before if coarser ones were no help", () => {
    const { steps, run } = createBlur();

    run(6000, (frame) => frame % 2 === 0);
    expect(steps.at(-1)).toBe(steps[0]);
    expect(steps).toHaveLength(5);
  });
});
