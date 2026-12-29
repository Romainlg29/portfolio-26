import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pressWornKeys, shutWornKeys, useWornKeys } from "@/deck/wornKeys";
import { useControls } from "@/dogfight/input/useControls";
import { ButtonEar } from "@/headset/ButtonEar";

const [TRIGGER, LOWER] = [0, 4] as const;

const createSources = () => {
  const buttons = Array.from({ length: 6 }, () => ({ value: 0 }));
  const source = { gamepad: { buttons, axes: [] } } as unknown;
  const ear = new ButtonEar();
  const hands = { left: { source: null }, right: { source } } as Parameters<
    ButtonEar["listen"]
  >[0];

  return {
    press: (button: number, value = 1) => {
      buttons[button]!.value = value;
    },
    listen: (milliseconds: number) => ear.listen(hands, milliseconds),
  };
};

const worn = () => useControls.getState().worn["right-lower"];

beforeEach(() => {
  pressWornKeys("worn-open");
  useControls.getState().takeOffWorn("nextArm");
  useControls.getState().takeOffWorn("showMissile");
});
afterEach(() => {
  shutWornKeys();
  useControls.getState().resetWorn();
});

describe("the button that a page asks for", () => {
  it("is heard only while it is asked for", () => {
    const { press, listen } = createSources();

    press(LOWER);
    expect(listen(0)).toBe(false);
    press(LOWER, 0);
    expect(listen(10)).toBe(false);
    pressWornKeys("worn-action-launch");
    expect(listen(20)).toBe(true);
    press(LOWER);
    listen(30);
    press(LOWER, 0);
    listen(40);
    expect(worn().tap).toEqual(["launch"]);
    expect(listen(50)).toBe(false);
  });

  it("is a held one once it is down for long, and none that was before", () => {
    const { press, listen } = createSources();

    press(LOWER);
    pressWornKeys("worn-action-launch");
    listen(0);
    listen(2000);
    press(LOWER, 0);
    listen(2010);
    expect(useWornKeys.getState().action).toBe("launch");
    press(LOWER);
    listen(2020);
    listen(2600);
    expect(worn()).toEqual({ tap: [], held: ["launch"] });
  });

  it("is never the trigger, which points at the page", () => {
    const { press, listen } = createSources();

    pressWornKeys("worn-action-launch");
    listen(0);
    press(TRIGGER);
    listen(10);
    press(TRIGGER, 0);
    listen(20);
    expect(useWornKeys.getState().action).toBe("launch");
  });
});
