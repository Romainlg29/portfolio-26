import { describe, expect, it } from "vitest";
import { lockWords, refusalWords } from "../src/dogfight/hud/paintLock";
import type { View } from "../src/dogfight/net/messages";

const you = (parts: Partial<View["you"]>): View["you"] =>
  ({
    lockOn: null,
    launchRefusal: null,
    helmetRadians: 0.14,
    ...parts,
  }) as View["you"];

describe("why a launch is refused, on the visor", () => {
  it("is what the server says, and nothing when the missile can go", () => {
    expect(refusalWords(you({ launchRefusal: "noHeat" }), "OFF AXIS")).toBe(
      "NO HEAT",
    );
    expect(refusalWords(you({}), "OFF AXIS")).toBeNull();
  });

  it("is the display's own reckoning with a server from before", () => {
    expect(refusalWords(you({ helmetRadians: 0 }), "OFF AXIS")).toBe(
      "OFF AXIS",
    );
  });
});

describe("what a lock is called", () => {
  it("names the sensor, at once by the helmet and once held by the nose", () => {
    const lockOn = { sensor: "infrared", progress: 0.4 } as const;

    expect(lockWords(you({ lockOn: { ...lockOn, by: "helmet" } }))).toBe(
      "IR LOCKING",
    );
    expect(
      lockWords(you({ lockOn: { ...lockOn, by: "boresight" } })),
    ).toBeNull();
    expect(
      lockWords(
        you({ lockOn: { by: "boresight", sensor: "radar", progress: 1 } }),
      ),
    ).toBe("RDR LOCK");
  });

  it("says when a radar missile starts without the radar", () => {
    const lockOn = {
      by: "boresight",
      sensor: "infrared",
      progress: 1,
    } as const;

    expect(lockWords(you({ lockOn, weapon: "aam_long_range" }))).toBe(
      "IOG LOCK",
    );
  });
});
