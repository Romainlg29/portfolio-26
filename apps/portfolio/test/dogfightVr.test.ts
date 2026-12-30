import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tears } from "@/dogfight/combat/Tears";
import { pressWornKeys, shutWornKeys, useWornKeys } from "@/deck/wornKeys";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { useHelmet } from "@/dogfight/hud/useHelmet";
import { FULL_THROTTLE, PilotInput } from "@/dogfight/input/PilotInput";
import { useControls } from "@/dogfight/input/useControls";
import { VrHands } from "@/dogfight/vr/VrHands";
import type { View } from "@/dogfight/net/messages";
import { createHand, GRIP, LOWER, STICK, TRIGGER, UPPER } from "./createHand";

const FRAME_SECONDS = 1 / 72;
/** Frames after which a hand that closed on its lever may fire. */
const SETTLED = 40;
const wearHeadset = () => {
  const left = createHand("left");
  const right = createHand("right");
  const input = new PilotInput([]);
  const act = vi.fn<(action: string) => void>();
  const onCenter = vi.fn<() => void>();
  const onMenu = vi.fn<() => void>();
  const onShowMissile = vi.fn<() => void>();
  let milliseconds = 0;
  const cursor = {
    point: null as object | null,
    follow(push: object | null) {
      this.point = push;
    },
    press: vi.fn<() => boolean>(() => true),
  };
  const hands = new VrHands({
    combat: {
      input,
      act,
      onEvent: () => () => {},
      tears: new Tears(),
      isGunFiring: false,
      isGunsOnly: false,
      view: { you: { weapon: "aam_long_range" } } as View,
    },
    cursor: cursor as never,
    onCenter,
    onMenu,
    onPlay: vi.fn<() => void>(),
    onShowMissile,
  });

  input.add(hands);

  return {
    left,
    right,
    input,
    act,
    cursor,
    onCenter,
    onMenu,
    onShowMissile,
    pass: (frames = 1) => {
      for (let i = 0; i < frames; i += 1) {
        milliseconds += FRAME_SECONDS * 1000;
        hands.track({ left: left.hand, right: right.hand }, milliseconds);
        input.read(FRAME_SECONDS);
      }
    },
  };
};

beforeEach(() => useDogfight.setState({ stage: "fight", isPaused: false }));
afterEach(() => {
  useDogfight.setState(useDogfight.getInitialState());
  useHelmet.setState(useHelmet.getInitialState());
  useControls.getState().resetWorn();
});

describe("the thumbs on a headset's controllers", () => {
  it("fly by the right, as a pad's stick does", () => {
    const { right, input, pass } = wearHeadset();

    right.tilt(1, 0);
    pass();
    expect(input.controls).toMatchObject({ roll: 1, pitch: 0 });

    right.tilt(0, 1);
    pass();
    expect(input.controls).toMatchObject({ roll: 0, pitch: 1 });
  });

  it("push the lever or the rudder by the left, never both", () => {
    const { left, input, pass } = wearHeadset();
    const before = input.controls.throttle;

    left.tilt(0.4, -0.9);
    pass(10);
    expect(input.controls.throttle).toBeGreaterThan(before);
    expect(input.controls.yaw).toBe(0);

    const after = input.controls.throttle;

    left.tilt(0.9, 0.4);
    pass(10);
    expect(input.controls.throttle).toBe(after);
    expect(input.controls.yaw).toBeGreaterThan(0.5);
  });
});

/** Presses a button for a moment. */
const tap = (
  { press }: ReturnType<typeof createHand>,
  button: number,
  pass: (frames?: number) => void,
): void => {
  press(button);
  pass(3);
  press(button, 0);
  pass();
};

describe("a hand that holds nothing", () => {
  it("fires and drops nothing: its trigger is for the cockpit", () => {
    const { left, right, input, act, pass } = wearHeadset();

    pass();
    for (const button of [TRIGGER, LOWER]) {
      left.press(button);
      right.press(button);
      pass(3);
      expect(input.controls.isFiring).toBe(false);
      left.press(button, 0);
      right.press(button, 0);
      pass();
    }
    expect(act).not.toHaveBeenCalled();
  });

  it("opens the menu, and centres the view, also as the jet waits", () => {
    const { left, right, onCenter, onMenu, pass } = wearHeadset();

    pass();
    tap(left, UPPER, pass);
    useDogfight.setState({ isPaused: true });
    tap(right, UPPER, pass);
    expect(onMenu).toHaveBeenCalledTimes(2);
    tap(right, STICK, pass);
    expect(onCenter).toHaveBeenCalledOnce();
  });
});

describe("the trigger of a hand that holds the stick", () => {
  it("fires the gun as long as it is held, and as the stick is", () => {
    const { right, input, pass } = wearHeadset();

    right.press(GRIP);
    pass(SETTLED);
    right.press(TRIGGER);
    pass(3);
    expect(input.controls.isFiring).toBe(true);

    right.press(GRIP, 0);
    pass();
    expect(input.controls.isFiring).toBe(false);
  });

  it("does not fire for a trigger that was pulled before", () => {
    const { right, input, pass } = wearHeadset();

    right.press(TRIGGER);
    pass(3);
    right.press(GRIP);
    pass(3);
    expect(input.controls.isFiring).toBe(false);
  });

  it("does not fire for one that closes with the hand", () => {
    const { right, input, pass } = wearHeadset();

    right.press(GRIP);
    pass(3);
    right.press(TRIGGER);
    pass(SETTLED);
    expect(input.controls.isFiring).toBe(false);

    right.press(TRIGGER, 0);
    pass();
    right.press(TRIGGER);
    pass();
    expect(input.controls.isFiring).toBe(true);
  });

  it("lets go what A has chosen: gun, radar, heat, and round again", () => {
    const { right, input, act, pass } = wearHeadset();

    right.press(GRIP);
    pass(SETTLED);
    expect(input.trigger).toBe("gun");

    // The one led by radar hangs there chosen already
    tap(right, LOWER, pass);
    expect(input.trigger).toBe("missile");
    expect(act).not.toHaveBeenCalled();
    tap(right, TRIGGER, pass);
    expect(act.mock.calls).toEqual([["launch"]]);
    expect(input.controls.isFiring).toBe(false);

    tap(right, LOWER, pass);
    expect(act).toHaveBeenLastCalledWith("switchWeapon");
  });
});

describe("a button that is held", () => {
  it("does its other thing once, and not its first", () => {
    const { left, right, input, act, onShowMissile, pass } = wearHeadset();

    left.press(GRIP);
    right.press(GRIP);
    pass();
    left.press(UPPER);
    right.press(UPPER);
    right.press(LOWER);
    pass(60);
    left.press(UPPER, 0);
    right.press(UPPER, 0);
    right.press(LOWER, 0);
    pass();
    expect(act.mock.calls).toEqual([["nextTarget"]]);
    expect(onShowMissile).toHaveBeenCalledOnce();
    expect(input.trigger).toBe("gun");
    expect(useHelmet.getState().isSeeThrough).toBe(true);
  });

  it("lets out flares at once, and chaff with them", () => {
    const { left, act, pass } = wearHeadset();

    left.press(GRIP);
    pass(SETTLED);
    left.press(TRIGGER);
    pass();
    expect(act.mock.calls).toEqual([["releaseDecoy"]]);
    pass(60);
    left.press(TRIGGER, 0);
    pass();
    expect(act.mock.calls).toEqual([["releaseDecoy"], ["releaseChaff"]]);
  });
});

describe("the thumb of the hand on the throttle", () => {
  it("moves the screen's cursor, and neither the lever nor the rudder", () => {
    const { left, input, cursor, pass } = wearHeadset();

    left.press(GRIP);
    pass();

    const { throttle } = input.controls;

    left.tilt(1, 0);
    pass(10);
    expect(cursor.point).toEqual({ across: 1, down: 0 });
    left.tilt(0, -1);
    pass(10);
    expect(cursor.point).toEqual({ across: 0, down: -1 });
    expect(input.controls).toMatchObject({ throttle, yaw: 0 });
  });

  it("has the pedals go over to the thumb on the stick", () => {
    const { right, input, pass } = wearHeadset();

    right.press(GRIP);
    pass();
    right.tilt(1, 0);
    pass();
    expect(input.controls).toMatchObject({ roll: 0, yaw: 1 });
  });

  it("picks by a press what the cursor is on, or else centres the view", () => {
    const { left, cursor, onCenter, pass } = wearHeadset();

    pass();
    tap(left, STICK, pass);
    expect(onCenter).toHaveBeenCalledOnce();
    left.press(GRIP);
    pass();
    tap(left, STICK, pass);
    expect(cursor.press).toHaveBeenCalledOnce();
    expect(onCenter).toHaveBeenCalledOnce();
  });
});

describe("a button that was given something else to do", () => {
  const { shareWorn, swapWorn, takeOffWorn } = useControls.getState();

  it("fires the gun from the other hand, as long as that grips", () => {
    const { left, right, input, pass } = wearHeadset();

    swapWorn({ button: "left-lower", way: "tap" }, "fire");
    left.press(GRIP);
    right.press(GRIP);
    pass(SETTLED);
    right.press(TRIGGER);
    pass(3);
    // What was on X: the air brake, once it is let go of
    right.press(TRIGGER, 0);
    pass();
    expect(input.controls.isFiring).toBe(false);
    expect(input.isBrakeOut).toBe(true);

    left.press(LOWER);
    pass(60);
    expect(input.controls.isFiring).toBe(true);
    left.press(GRIP, 0);
    pass();
    expect(input.controls.isFiring).toBe(false);
  });

  it("launches at once where it does nothing else", () => {
    const { right, act, pass } = wearHeadset();

    swapWorn({ button: "right-lower", way: "tap" }, "launch");
    takeOffWorn("showMissile");
    right.press(GRIP);
    pass(SETTLED);
    right.press(LOWER);
    pass();
    expect(act.mock.calls).toEqual([["launch"]]);
  });

  it("does two things at once, and the one that cannot wait first", () => {
    const { right, act, pass } = wearHeadset();

    shareWorn({ button: "right-upper", way: "tap" }, "releaseDecoy");
    right.press(GRIP);
    pass(SETTLED);
    right.press(UPPER);
    pass();
    expect(act.mock.calls).toEqual([["releaseDecoy"]]);
    right.press(UPPER, 0);
    pass();
    expect(act.mock.calls).toEqual([["releaseDecoy"], ["lock"]]);
  });

  it("does nothing where nothing is on it, and still opens the menu", () => {
    const { right, act, onMenu, pass } = wearHeadset();

    takeOffWorn("lock");
    right.press(GRIP);
    pass(SETTLED);
    tap(right, UPPER, pass);
    expect(act).not.toHaveBeenCalled();
    right.press(GRIP, 0);
    pass();
    tap(right, UPPER, pass);
    expect(onMenu).toHaveBeenCalledOnce();
  });
});

describe("the menu that asks for a button", () => {
  it("has the next one, which does nothing else", () => {
    const { right, onMenu, pass } = wearHeadset();

    pressWornKeys("worn-open");
    pressWornKeys("worn-action-launch");
    pass();
    right.press(UPPER);
    pass(60);
    // It is over the lock's button, by being held: that does the next target
    expect(useWornKeys.getState().taken).toEqual({
      button: "right-upper",
      way: "held",
    });
    right.press(UPPER, 0);
    pass(3);
    shutWornKeys();
    expect(onMenu).not.toHaveBeenCalled();
    tap(right, UPPER, pass);
    expect(onMenu).toHaveBeenCalledOnce();
  });
});

describe("a controller that drops out", () => {
  it("has tapped nothing", () => {
    const { left, onCenter, pass } = wearHeadset();

    pass();
    left.press(STICK);
    pass();
    left.hand.source = null;
    pass();
    expect(onCenter).not.toHaveBeenCalled();
  });
});

describe("a hand that squeezes its grip", () => {
  it("holds the stick from however it was held", () => {
    const { right, input, pass } = wearHeadset();
    const { attitude } = right.hand;
    const lean = (radians: number) =>
      attitude.setFromAxisAngle(new Vector3(0, 0, 1), radians);

    lean(0.3);
    right.press(GRIP);
    pass();
    expect(input.controls.roll).toBeCloseTo(0);

    // To the right: against the clock's way is positive
    lean(-0.4);
    pass();
    expect(input.controls.roll).toBeGreaterThan(0.9);

    right.press(GRIP, 0);
    pass();
    expect(input.controls.roll).toBeCloseTo(0);
  });

  it("holds the stick as it did while it is out of sight", () => {
    const { right, input, pass } = wearHeadset();

    pass();
    right.press(GRIP);
    pass();
    right.hand.place.x += 0.1;
    pass(30);

    const { roll } = input.controls;

    expect(roll).toBeGreaterThan(0.2);
    right.hand.isTracked = false;
    pass(5);
    expect(input.controls.roll).toBeCloseTo(roll, 1);
    right.press(GRIP, 0);
    pass(60);
    expect(input.controls.roll).toBeCloseTo(0, 1);
  });

  it("holds the lever, which stays where it is let go", () => {
    const { left, input, pass } = wearHeadset();

    left.press(GRIP);
    pass();

    const before = input.controls.throttle;

    left.hand.place.z = 0.11;
    pass();
    expect(input.controls.throttle).toBeCloseTo(before - FULL_THROTTLE / 2);

    left.press(GRIP, 0);
    pass(3);
    expect(input.controls.throttle).toBeCloseTo(before - FULL_THROTTLE / 2);
  });
});
