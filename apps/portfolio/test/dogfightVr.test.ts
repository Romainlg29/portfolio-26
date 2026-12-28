import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { drawsByWebGL } from "@/dogfight/drawsByWebGL";
import { useHelmet } from "@/dogfight/hud/useHelmet";
import { FULL_THROTTLE, PilotInput } from "@/dogfight/input/PilotInput";
import { reverseDepth, seeAll } from "@/dogfight/vr/eyes";
import { layOutKeys, MENU_SIZE } from "@/dogfight/vr/paintMenu";
import { VrHands } from "@/dogfight/vr/VrHands";

const FRAME_SECONDS = 1 / 72;
const QUEST =
  "Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 OculusBrowser/41.0 Chrome/138.0 VR Safari/537.36";
const [TRIGGER, GRIP, STICK, LOWER, UPPER] = [0, 1, 3, 4, 5] as const;

/** One controller, as the headset's browser describes it. */
const createHand = (handedness: "left" | "right") => {
  const buttons = Array.from({ length: 6 }, () => ({ value: 0 }));
  const axes = [0, 0, 0, 0];
  const place = {
    position: { x: 0, y: 0, z: 0 },
    orientation: new Quaternion(),
  };

  return {
    place,
    press: (button: number, value = 1) => {
      buttons[button]!.value = value;
    },
    tilt: (across: number, down: number) => {
      axes[2] = across;
      axes[3] = down;
    },
    source: { handedness, gamepad: { buttons, axes }, gripSpace: place },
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
  const onTouch = vi.fn<(side: string, isSure: boolean) => boolean>(
    () => false,
  );
  let milliseconds = 0;
  const hands = new VrHands({
    session: {
      inputSources: [left.source, right.source] as unknown as XRInputSource[],
    } as unknown as XRSession,
    combat: { input, act, onEvent: () => () => {}, isGunFiring: false },
    onCenter,
    onMenu,
    onShowMissile,
    onTouch,
  });
  const frame = {
    getPose: (place: unknown) => ({ transform: place }),
  } as unknown as XRFrame;

  input.add(hands);

  return {
    left,
    right,
    input,
    act,
    onCenter,
    onMenu,
    onShowMissile,
    onTouch,
    pass: (frames = 1) => {
      for (let i = 0; i < frames; i += 1) {
        milliseconds += FRAME_SECONDS * 1000;
        hands.track(frame, {} as XRReferenceSpace, milliseconds);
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

describe("a headset's buttons", () => {
  it("fire once the trigger that chose the fight is let go", () => {
    const { right, input, pass } = wearHeadset();

    right.press(TRIGGER);
    pass(3);
    expect(input.controls.isFiring).toBe(false);

    right.press(TRIGGER, 0);
    pass();
    right.press(TRIGGER);
    pass();
    expect(input.controls.isFiring).toBe(true);
  });

  it("act once for each press", () => {
    const { left, right, act, onCenter, onMenu, pass } = wearHeadset();

    right.press(LOWER);
    pass(5);
    right.press(LOWER, 0);
    right.press(UPPER);
    left.press(LOWER);
    pass(5);
    // The one that does another thing when held waits to be let go of
    expect(act.mock.calls.map(([action]) => action)).toEqual([
      "launch",
      "releaseDecoy",
    ]);
    right.press(UPPER, 0);
    pass();
    expect(act).toHaveBeenLastCalledWith("switchWeapon");

    right.press(STICK);
    left.press(UPPER);
    pass(5);
    right.press(STICK, 0);
    left.press(UPPER, 0);
    pass();
    expect(onCenter).toHaveBeenCalledOnce();
    expect(onMenu).toHaveBeenCalledOnce();
  });

  it("do nothing to a jet that waits, but still open the menu", () => {
    const { left, right, input, act, onMenu, pass } = wearHeadset();

    useDogfight.setState({ isPaused: true });
    right.tilt(1, 1);
    right.press(LOWER);
    left.press(UPPER);
    // Held however long, as there is nothing to hold for
    pass(60);
    left.press(UPPER, 0);
    pass();
    expect(input.controls).toMatchObject({ roll: 0, pitch: 0 });
    expect(act).not.toHaveBeenCalled();
    expect(onMenu).toHaveBeenCalledOnce();
  });
});

describe("a button that is held", () => {
  it("does its other thing once, and not its first", () => {
    const { left, right, act, onMenu, pass } = wearHeadset();

    right.press(UPPER);
    left.press(UPPER);
    left.press(STICK);
    right.press(STICK);
    pass(60);
    for (const [hand, button] of [
      [right, UPPER],
      [left, UPPER],
      [left, STICK],
      [right, STICK],
    ] as const) {
      hand.press(button, 0);
    }
    pass();
    expect(act.mock.calls.map(([action]) => action)).toEqual(["switchRadar"]);
    expect(onMenu).not.toHaveBeenCalled();
    expect(useHelmet.getState()).toEqual({
      isMarking: false,
      isSeeThrough: true,
      isNightView: true,
    });
  });

  it("lets out flares at once, and chaff with them", () => {
    const { left, act, pass } = wearHeadset();

    left.press(LOWER);
    pass();
    expect(act.mock.calls).toEqual([["releaseDecoy"]]);
    pass(60);
    left.press(LOWER, 0);
    pass();
    expect(act.mock.calls).toEqual([["releaseDecoy"], ["releaseChaff"]]);
  });
});

describe("the button that launches", () => {
  it("does so at once, and shows the missile only while it is held on", () => {
    const { right, act, onShowMissile, pass } = wearHeadset();

    right.press(LOWER);
    pass();
    expect(act.mock.calls).toEqual([["launch"]]);
    right.press(LOWER, 0);
    pass(60);
    expect(onShowMissile).not.toHaveBeenCalled();

    right.press(LOWER);
    pass(60);
    right.press(LOWER, 0);
    pass();
    expect(act).toHaveBeenCalledTimes(2);
    expect(onShowMissile).toHaveBeenCalledOnce();
  });
});

describe("a trigger by the cockpit", () => {
  it("presses what the hand is on, and fires nothing", () => {
    const { left, right, input, onTouch, pass } = wearHeadset();

    pass();
    onTouch.mockReturnValue(true);
    right.press(TRIGGER);
    left.press(TRIGGER);
    pass(5);
    expect(onTouch.mock.calls).toEqual([
      ["right", false],
      ["left", false],
    ]);
    expect(input.controls.isFiring).toBe(false);

    onTouch.mockReturnValue(false);
    right.press(TRIGGER, 0);
    pass();
    right.press(TRIGGER);
    pass();
    expect(input.controls.isFiring).toBe(true);
  });
});

describe("a trigger held by the cockpit", () => {
  it("reaches the guarded switches, from the left hand alone", () => {
    const { left, right, onTouch, pass } = wearHeadset();

    pass();
    right.press(TRIGGER);
    left.press(TRIGGER);
    pass(60);
    expect(onTouch.mock.calls).toEqual([
      ["right", false],
      ["left", false],
      ["left", true],
    ]);
  });
});

describe("a controller that drops out", () => {
  it("has tapped nothing", () => {
    const { left, onMenu, pass } = wearHeadset();

    pass();
    left.press(UPPER);
    pass();
    left.source.gamepad = null as never;
    pass();
    expect(onMenu).not.toHaveBeenCalled();
  });
});

describe("a hand that squeezes its grip", () => {
  it("holds the stick from however it was held", () => {
    const { right, input, pass } = wearHeadset();
    const { orientation } = right.place;
    const lean = (radians: number) =>
      orientation.setFromAxisAngle(new Vector3(0, 0, 1), radians);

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

  it("holds the lever, which stays where it is let go", () => {
    const { left, input, pass } = wearHeadset();

    left.press(GRIP);
    pass();

    const before = input.controls.throttle;

    left.place.position.z = 0.11;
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

describe("the menu in the cockpit", () => {
  it("keeps every key on the panel, and none over another", () => {
    const key = { name: "", press: () => {} };
    const boxes = layOutKeys({
      title: "",
      lines: [],
      keys: [[key], [key, key, key], [key, key]],
      foot: "",
    });

    expect(boxes).toHaveLength(6);
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(MENU_SIZE.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(MENU_SIZE.height);

      const next = boxes[index + 1];

      if (next?.y === box.y) {
        expect(next.x).toBeGreaterThan(box.x + box.width);
      } else if (next) {
        expect(next.y).toBeGreaterThan(box.y + box.height);
      }
    }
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
