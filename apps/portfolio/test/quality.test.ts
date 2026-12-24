import { describe, expect, it } from "vitest";
import {
  chooseJetLevel,
  chooseQuality,
  type DeviceProfile,
  qualityByName,
} from "@/quality/quality";

const desktop: DeviceProfile = {
  isTouch: false,
  shortSidePixels: 1080,
  pixelRatio: 1,
  processorCores: 10,
  memoryGigabytes: 8,
};

describe("chooseQuality", () => {
  it("gives a desktop the hero jet", () => {
    expect(chooseQuality(desktop).finestJetLevel).toBe(0);
  });

  it("never loads the hero jet on what is held in a hand", () => {
    const phone = { ...desktop, isTouch: true, shortSidePixels: 390 };
    const tablet = { ...desktop, isTouch: true, shortSidePixels: 834 };

    expect(chooseQuality(phone).finestJetLevel).toBeGreaterThan(0);
    expect(chooseQuality(tablet).finestJetLevel).toBeGreaterThan(0);
  });

  it("takes a step down for few cores or little memory", () => {
    expect(chooseQuality({ ...desktop, processorCores: 4 }).tier).toBe(
      "medium",
    );
    expect(chooseQuality({ ...desktop, memoryGigabytes: 4 }).tier).toBe(
      "medium",
    );
  });

  it("does not punish a browser that hides its memory", () => {
    expect(chooseQuality({ ...desktop, memoryGigabytes: undefined }).tier).toBe(
      "high",
    );
  });

  it("only takes a name it has", () => {
    expect(qualityByName("low")?.tier).toBe("low");
    expect(qualityByName("toString")).toBeNull();
    expect(qualityByName(null)).toBeNull();
  });
});

describe("chooseJetLevel", () => {
  it("coarsens with distance", () => {
    const levels = [5, 100, 400, 1500, 9000].map((meters) =>
      chooseJetLevel(meters, 0),
    );

    expect(levels).toEqual([0, 1, 2, 3, 4]);
  });

  it("never goes finer than the device may", () => {
    expect(chooseJetLevel(5, 1)).toBe(1);
  });

  it("does not flicker at a level's edge", () => {
    expect(chooseJetLevel(42, 0, 0)).toBe(0);
    expect(chooseJetLevel(42, 0, 1)).toBe(1);
    expect(chooseJetLevel(45, 0, 0)).toBe(1);
  });
});
