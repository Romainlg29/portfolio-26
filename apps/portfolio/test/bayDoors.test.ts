import { beforeEach, describe, expect, it } from "vitest";
import { useJetSide } from "@/camera/jetSide";
import { useJetSettings } from "@/jet/settings";

const isOpen = () => useJetSettings.getState().isBayOpen;
const lookAt = useJetSide.getState().lookAt;

describe("the weapon bay under the jet", () => {
  beforeEach(() => {
    lookAt("front");
    if (isOpen()) useJetSettings.getState().toggleBay();
  });

  it("opens as the visitor goes under it, and shuts as they leave", () => {
    lookAt("bay");
    expect(isOpen()).toBe(true);
    lookAt("rear");
    expect(isOpen()).toBe(false);
  });

  it("stays open where a hand had opened it", () => {
    useJetSettings.getState().toggleBay();
    lookAt("front");
    lookAt("bay");
    lookAt("front");
    expect(isOpen()).toBe(true);
  });

  it("can be shut from under it, and opened again", () => {
    lookAt("bay");
    useJetSettings.getState().toggleBay();
    expect(isOpen()).toBe(false);
    useJetSettings.getState().showBay();
    expect(isOpen()).toBe(true);
  });
});
