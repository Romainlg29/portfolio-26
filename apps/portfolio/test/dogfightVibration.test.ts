import { describe, expect, it, vi } from "vitest";
import { feelOf } from "@/dogfight/haptics/feelOf";
import { FEELS, type FeelName, lengthOf } from "@/dogfight/haptics/feels";
import { Vibrator } from "@/dogfight/haptics/Vibrator";
import { parseControls } from "@/dogfight/input/useControls";
import type { FightEvent } from "@/dogfight/net/messages";

const names = Object.keys(FEELS) as FeelName[];

const createVibrator = () => {
  const vibrate = vi.fn<(pattern: number | number[]) => void>();

  return { vibrate, vibrator: new Vibrator(vibrate) };
};

describe("what the phone does for each thing that is felt", () => {
  it("is different each time", () => {
    const patterns = names.map((name) => FEELS[name].pattern.join());

    expect(new Set(patterns).size).toBe(names.length);
  });

  it("lets a missile's launch and hits be felt over a key and the gun", () => {
    for (const weak of ["gun", "press", "buffet"] as const) {
      for (const strong of ["launch", "struck", "crash", "round"] as const) {
        const { vibrate, vibrator } = createVibrator();

        vibrator.feel(weak, 0);
        vibrator.feel(strong, 1);
        expect(vibrate).toHaveBeenLastCalledWith([...FEELS[strong].pattern]);

        vibrator.feel(weak, 2);
        expect(vibrate).toHaveBeenCalledTimes(2);
      }
    }
  });

  it("never piles up, however often the gun asks", () => {
    const { vibrate, vibrator } = createVibrator();

    for (let now = 0; now < 3000; now += 10) vibrator.feel("gun", now);

    expect(vibrate.mock.calls.length).toBeLessThanOrEqual(
      Math.ceil(3000 / lengthOf("gun")),
    );
  });

  it("says a warning again only after a wait", () => {
    const { vibrate, vibrator } = createVibrator();

    for (let now = 0; now < 2400; now += 50) vibrator.feel("warning", now);

    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it("ends the gun as it is let go of, and nothing stronger with it", () => {
    const { vibrate, vibrator } = createVibrator();

    vibrator.feel("gun", 0);
    vibrator.end("gun", 10);
    expect(vibrate).toHaveBeenLastCalledWith(0);

    vibrator.feel("struck", 1000);
    vibrator.end("gun", 1010);
    expect(vibrator.feltAt(1010)).toBe("struck");
  });

  it("stops once, and not again at each look", () => {
    const { vibrate, vibrator } = createVibrator();

    vibrator.stop();
    expect(vibrate).not.toHaveBeenCalled();

    vibrator.feel("struck", 0);
    vibrator.stop();
    vibrator.stop();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });
});

describe("what is felt of a fight", () => {
  const hit = (on: "one" | "two", weapon: string) =>
    ({ type: "hit", on, weapon, damage: 5 }) as FightEvent;
  const launch = { type: "launched", by: "one", missile: 1 } as FightEvent;

  it("is the visitor's own", () => {
    expect(feelOf(launch, "one")).toBe("launch");
    expect(feelOf(launch, "two")).toBeNull();
    expect(feelOf(hit("one", "gun"), "one")).toBe("round");
    expect(feelOf(hit("one", "aam_long_range"), "one")).toBe("struck");
    expect(feelOf(hit("two", "gun"), "one")).toBeNull();
  });
});

describe("the choice of vibration", () => {
  it("is kept, and left to the system until it is made", () => {
    expect(parseControls(null).isVibrationOn).toBeNull();
    expect(parseControls('{"isVibrationOn":false}').isVibrationOn).toBe(false);
    expect(parseControls('{"isVibrationOn":"loud"}').isVibrationOn).toBeNull();
  });
});
