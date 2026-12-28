import { describe, expect, it } from "vitest";
import {
  chooseJetLevel,
  chooseQuality,
  type DeviceProfile,
  FIRST_LEVEL,
  qualityByName,
} from "@/quality/quality";

const desktop: DeviceProfile = {
  isTouch: false,
  isHeadset: false,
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

  it("draws the least for a headset, whatever its processor says", () => {
    expect(chooseQuality({ ...desktop, isHeadset: true }).tier).toBe("low");
  });

  it("gives a headset screens that can be read all the same", () => {
    const { consoleWidthPixels } = chooseQuality({
      ...desktop,
      isHeadset: true,
    });

    expect(consoleWidthPixels).toBe(chooseQuality(desktop).consoleWidthPixels);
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
  const high = qualityByName("high")!;
  const low = qualityByName("low")!;
  const desk = { isClose: false, hasRoom: false };
  const beside = { isClose: true, hasRoom: false };

  it("fetches no finer jet for the desk on a slow network", () => {
    expect(chooseJetLevel(desk, high)).toBe(FIRST_LEVEL);
    expect(chooseJetLevel(desk, low)).toBe(FIRST_LEVEL);
  });

  it("gets the next one ready where that costs no wait, not the largest", () => {
    expect(chooseJetLevel({ ...desk, hasRoom: true }, high)).toBe(1);
    expect(chooseJetLevel({ ...desk, hasRoom: true }, low)).toBe(1);
  });

  it("gives the finest the device may have beside the jet", () => {
    expect(chooseJetLevel(beside, high)).toBe(0);
    expect(chooseJetLevel(beside, low)).toBe(low.finestJetLevel);
  });

  it("keeps what is there on the way back", () => {
    expect(chooseJetLevel(desk, high, 0)).toBe(0);
    expect(chooseJetLevel(beside, high, 1)).toBe(0);
  });
});
