import { beforeEach, describe, expect, it } from "vitest";
import { useJetSide } from "@/camera/jetSide";
import { lookUnderJet, useJetSettings } from "@/jet/settings";

const isOpen = () => useJetSettings.getState().isBayOpen;
const throwBay = () => useJetSettings.getState().toggleBay();

describe("the weapon bay under the jet", () => {
  beforeEach(() => {
    lookUnderJet(false);
    if (isOpen()) throwBay();
    useJetSide.getState().lookAt("front");
  });

  it("opens as the visitor goes under it, and shuts as they come out", () => {
    lookUnderJet(true);
    expect(isOpen()).toBe(true);
    lookUnderJet(false);
    expect(isOpen()).toBe(false);
    lookUnderJet(true);
    expect(isOpen()).toBe(true);
  });

  it("stays open where a hand had opened it", () => {
    throwBay();
    lookUnderJet(true);
    lookUnderJet(false);
    expect(isOpen()).toBe(true);
  });

  it("can be shut from under it, which turns to the nose", () => {
    useJetSide.getState().lookAt("bay");
    lookUnderJet(true);
    throwBay();
    expect(isOpen()).toBe(false);
    expect(useJetSide.getState().side).toBe("front");
  });
});
