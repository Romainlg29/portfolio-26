import { readFileSync } from "node:fs";
import { DataUtils } from "three";
import { describe, expect, it } from "vitest";
import { isRoomToSpare, measureMegabits } from "@/loading/connection";
import { lightOfLevels } from "@/loading/panorama";

const file = (kilobytes: number, from: number, to: number) => ({
  transferSize: kilobytes * 1000,
  requestStart: from,
  responseEnd: to,
});

describe("the network", () => {
  it("is measured by all that came side by side", () => {
    // 1 MB in all, in a second
    const files = [file(600, 100, 1100), file(400, 100, 700), file(1, 0, 5000)];

    expect(measureMegabits(files)).toBeCloseTo(8);
  });

  it("has nothing to tell of a second visit, whose files are kept", () => {
    expect(measureMegabits([file(0, 10, 12)])).toBeNull();
    expect(isRoomToSpare(null)).toBe(true);
  });

  it("has no room when it is slow, or its data is to be saved", () => {
    expect(isRoomToSpare(50)).toBe(true);
    expect(isRoomToSpare(2)).toBe(false);
    expect(isRoomToSpare(50, { saveData: true })).toBe(false);
  });

  it("has room on a line of 5 megabits, of which files get a little less", () => {
    expect(isRoomToSpare(4.6)).toBe(true);
  });

  it("takes the browser's word only where it has measured nothing itself", () => {
    expect(isRoomToSpare(50, { downlink: 1.5 })).toBe(true);
    expect(isRoomToSpare(null, { downlink: 1.5 })).toBe(false);
    expect(isRoomToSpare(null, { downlink: 10 })).toBe(true);
  });
});

describe("a panorama's levels", () => {
  const light = lightOfLevels({ gain: 1000, max: 38 });
  const lightAt = (level: number): number =>
    DataUtils.fromHalfFloat(light[level]!);

  it("go from no light to the brightest", () => {
    expect(lightAt(0)).toBe(0);
    expect(lightAt(255)).toBeCloseTo(38, 1);
  });

  it("are near enough for no step to be seen", () => {
    for (let level = 60; level < 255; level += 1) {
      expect(lightAt(level + 1) / lightAt(level)).toBeLessThan(1.06);
    }
  });
});

describe("the light the hangar shines with", () => {
  it("says how bright each of its pictures is", () => {
    const manifest: unknown = JSON.parse(
      readFileSync(
        new URL("../public/textures/hangar/lighting.json", import.meta.url),
        "utf8",
      ),
    );

    expect(manifest).toMatchObject({
      environment_gain: 1000,
      states: {
        lit: { environment: "lit_environment.avif" },
        daylight: { environment: "daylight_environment.avif" },
      },
    });
  });
});
