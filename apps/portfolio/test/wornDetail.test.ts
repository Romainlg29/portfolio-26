import { afterEach, describe, expect, it } from "vitest";
import {
  COARSER_CLOUDS,
  COARSEST_CLOUDS,
  NO_SMOKE,
  restoreDetail,
  wornDetail,
} from "@/dogfight/vr/wornDetail";

afterEach(restoreDetail);

describe("what a headset leaves out", () => {
  it("is there again once it is given back, step by step", () => {
    const before = { ...wornDetail };

    COARSER_CLOUDS(true);
    NO_SMOKE(true);
    const { cloudPixels } = wornDetail;

    COARSEST_CLOUDS(true);
    expect(wornDetail.cloudPixels).toBeLessThan(cloudPixels);
    expect(wornDetail.hasSmoke).toBe(false);

    COARSEST_CLOUDS(false);
    expect(wornDetail.cloudPixels).toBe(cloudPixels);
    NO_SMOKE(false);
    COARSER_CLOUDS(false);
    expect(wornDetail).toStrictEqual(before);
  });
});
