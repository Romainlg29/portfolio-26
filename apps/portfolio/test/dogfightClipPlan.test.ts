import { describe, expect, it } from "vitest";
import { LONGEST_CLIP_SECONDS, paceAt } from "@/dogfight/clips/clipEdit";
import {
  clipSizeFor,
  fitFrame,
  pixelRatioFor,
  shapeFor,
} from "@/dogfight/clips/clipPicture";
import { planClip, planSection } from "@/dogfight/clips/planClip";

const SIZE = { width: 1280, height: 720 };

describe("what a clip shows", () => {
  const KILLS = [20, 60];

  it("is the last kill of a replay that was not taken anywhere", () => {
    expect(planClip(4, 60, KILLS).killSeconds).toBe(60);
    expect(planClip(60, 60, KILLS).killSeconds).toBe(60);
  });

  it("is the kill near to where the replay is", () => {
    expect(planClip(14, 60, KILLS).killSeconds).toBe(20);
  });

  it("is the moment itself where no kill is near", () => {
    expect(planClip(40, 60, KILLS)).toEqual({
      fromSeconds: 35,
      untilSeconds: 45,
      killSeconds: null,
    });
  });

  it.each([0, 2, 28, 30])("stays within the flight at %d seconds", (now) => {
    const { fromSeconds, untilSeconds } = planClip(now, 30, []);

    expect(fromSeconds).toBeGreaterThanOrEqual(0);
    expect(untilSeconds).toBeLessThanOrEqual(30);
    expect(untilSeconds - fromSeconds).toBeCloseTo(10);
  });

  it("is the part that the visitor marked, as far as a clip can be", () => {
    const marked = { fromSeconds: 20, untilSeconds: 32 };

    expect(planSection(marked, [10, 30])).toEqual({
      ...marked,
      killSeconds: 30,
    });
    expect(planSection({ fromSeconds: 20, untilSeconds: 500 }, [300])).toEqual({
      fromSeconds: 20,
      untilSeconds: 20 + LONGEST_CLIP_SECONDS,
      killSeconds: null,
    });
  });

  it("is slower only round a kill", () => {
    expect(paceAt({ speed: "kills" }, 57, KILLS)).toBe(1);
    expect(paceAt({ speed: "kills" }, 60, KILLS)).toBeLessThan(1);
    expect(paceAt({ speed: "kills" }, 62, KILLS)).toBe(1);
    expect(paceAt({ speed: 1 }, 60, KILLS)).toBe(1);
    expect(paceAt({ speed: 0.5 }, 40, KILLS)).toBe(0.5);
  });
});

describe("the picture of a clip", () => {
  it("is upright on a phone that is", () => {
    expect(
      clipSizeFor({
        shape: shapeFor({ width: 390, height: 844 }),
        isFine: false,
      }),
    ).toEqual({
      width: 720,
      height: 1280,
    });
    expect(
      clipSizeFor({
        shape: shapeFor({ width: 1440, height: 900 }),
        isFine: true,
      }),
    ).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it("fills the clip and keeps its shape", () => {
    const window = { width: 1440, height: 900 };
    const ratio = pixelRatioFor(window, SIZE);
    const picture = {
      width: window.width * ratio,
      height: window.height * ratio,
    };
    const { width, height, left, top } = fitFrame(picture, SIZE);

    expect(width).toBeGreaterThanOrEqual(SIZE.width - 1e-6);
    expect(width / height).toBeCloseTo(SIZE.width / SIZE.height);
    expect(left * 2 + width).toBeCloseTo(picture.width);
    expect(top * 2 + height).toBeCloseTo(picture.height);
  });
});
