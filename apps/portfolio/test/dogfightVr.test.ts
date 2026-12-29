import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { drawsByWebGL } from "@/dogfight/drawsByWebGL";
import { useHelmet } from "@/dogfight/hud/useHelmet";
import { FULL_THROTTLE, PilotInput } from "@/dogfight/input/PilotInput";
import { useControls } from "@/dogfight/input/useControls";
import { reverseDepth, seeAll } from "@/headset/eyes";
import { VrHands } from "@/dogfight/vr/VrHands";
import type { View } from "@/dogfight/net/messages";

const FRAME_SECONDS = 1 / 72;
const QUEST =
  "Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 OculusBrowser/41.0 Chrome/138.0 VR Safari/537.36";
/** Frames after which a hand that closed on its lever may fire. */
const SETTLED = 40;
const [TRIGGER, GRIP, STICK, LOWER, UPPER] = [0, 1, 3, 4, 5] as const;

/** One controller, as the headset's browser describes it. */
const createHand = (handedness: "left" | "right") => {
  const buttons = Array.from({ length: 6 }, () => ({ value: 0 }));
  const axes = [0, 0, 0, 0];
  const hand = {
    place: new Vector3(),
    attitude: new Quaternion(),
    isTracked: true,
    isTaken: false,
    get isSqueezed() {
      return buttons[GRIP]!.value > 0.5;
    },
    source: { handedness, gamepad: { buttons, axes } } as unknown,
  };

  return {
    hand: hand as unknown as {
      place: Vector3;
      attitude: Quaternion;
      isTracked: boolean;
      isTaken: boolean;
      isSqueezed: boolean;
      source: XRInputSource | null;
    },
    press: (button: number, value = 1) => {
      buttons[button]!.value = value;
    },
    tilt: (across: number, down: number) => {
      axes[2] = across;
      axes[3] = down;
    },
  };
};

const wearHeadset = () => {
  const left = createHand("left");
  const right = createHand("right");
  const input = new PilotInput([]);
  const act = vi.fn<(action: string) => void>();
  const onCenter = vi.fn<() => void>();
  const onMenu = vi.fn<() => void>();
  const onShowMissile = vi.fn<() => void>();
  let milliseconds = 0;
  const hands = new VrHands({
    combat: {
      input,
      act,
      onEvent: () => () => {},
      isGunFiring: false,
      isGunsOnly: false,
      view: { you: { weapon: "aam_long_range" } } as View,
    },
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
  vi.unstubAllGlobals();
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

describe("a button that was given something else to do", () => {
  const { bindWorn } = useControls.getState();

  it("fires the gun from the other hand, as long as that grips", () => {
    const { left, right, input, pass } = wearHeadset();

    bindWorn({ button: "left-lower", way: "tap" }, "fire");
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

    bindWorn({ button: "right-lower", way: "tap" }, "launch");
    bindWorn({ button: "right-lower", way: "held" }, null);
    right.press(GRIP);
    pass(SETTLED);
    right.press(LOWER);
    pass();
    expect(act.mock.calls).toEqual([["launch"]]);
  });

  it("does nothing where nothing is on it, and still opens the menu", () => {
    const { right, act, onMenu, pass } = wearHeadset();

    bindWorn({ button: "right-upper", way: "tap" }, null);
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

describe("the eyes of a headset", () => {
  it("keep their depth the other way round: near is 1, far is 0", () => {
    const eye = new PerspectiveCamera(90, 1, 0.1, 1000);
    const depthAt = (meters: number) =>
      new Vector3(0, 0, -meters).applyMatrix4(eye.projectionMatrix).z;

    reverseDepth(eye, 0.1, 1000);
    expect(depthAt(0.1)).toBeCloseTo(1);
    expect(depthAt(1000)).toBeCloseTo(0);
  });

  it("are both within what the land is chosen by", () => {
    const eye = new PerspectiveCamera(90, 1, 0.1, 1000);

    // Looks farther out to one side, as each eye does
    eye.projectionMatrix.makePerspective(-0.14, 0.09, 0.1, -0.12, 0.1, 1000);

    const both = new PerspectiveCamera();

    seeAll(both, [eye]);

    const up = Math.tan((both.fov * Math.PI) / 360);

    expect(up).toBeCloseTo(1.2);
    expect(up * both.aspect).toBeCloseTo(1.4);
  });
});

describe("what a visitor's browser is drawn by", () => {
  const visit = (userAgent: string, address: string, extra = {}) => {
    vi.stubGlobal("navigator", { userAgent, ...extra });
    vi.stubGlobal("location", { href: `https://site.test${address}` });
  };

  it("is WebGL on a Quest, and nowhere else unless asked for", () => {
    visit(QUEST, "/dogfight/", { xr: {} });
    expect(drawsByWebGL()).toBe(true);

    // Chrome on a desk has WebXR too
    visit("Mozilla/5.0 Chrome/138.0 Safari/537.36", "/dogfight/", { xr: {} });
    expect(drawsByWebGL()).toBe(false);

    visit("Mozilla/5.0 Safari/605.1.15", "/dogfight/?renderer=webgl");
    expect(drawsByWebGL()).toBe(true);
  });
});
