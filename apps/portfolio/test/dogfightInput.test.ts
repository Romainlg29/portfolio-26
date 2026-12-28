import { afterEach, describe, expect, it, vi } from "vitest";
import { Controller, shapeStick } from "@/dogfight/input/Controller";
import { Keyboard } from "@/dogfight/input/Keyboard";
import {
  type Action,
  FULL_THROTTLE,
  PilotInput,
} from "@/dogfight/input/PilotInput";
import { readMessage } from "@/dogfight/net/messages";

const FRAME_SECONDS = 1 / 60;

/** A device that holds the lever one way. */
const createLever = (lever: number) => ({
  read: (demand: { lever: number }) => {
    demand.lever += lever;
  },
  release: () => {},
  dispose: () => {},
});

const readFor = (input: PilotInput, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / FRAME_SECONDS); i += 1) {
    input.read(FRAME_SECONDS);
  }
};

afterEach(() => vi.unstubAllGlobals());

describe("a stick", () => {
  it("rests near the middle, and reaches all of it at the rim", () => {
    expect(shapeStick(0.1)).toBe(0);
    expect(shapeStick(1)).toBe(1);
    expect(shapeStick(-1)).toBe(-1);
  });

  it("is finer near the middle than at the rim", () => {
    const near = shapeStick(0.4) - shapeStick(0.3);
    const far = shapeStick(1) - shapeStick(0.9);

    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(far);
  });
});

describe("the lever", () => {
  it("waits at the stop before reheat, then goes past it", () => {
    const input = new PilotInput([createLever(1)]);

    // From 0.9 it is at the stop in an eighth of a second
    readFor(input, 0.25);
    expect(input.controls.throttle).toBe(1);
    readFor(input, 1);
    expect(input.controls.throttle).toBeCloseTo(FULL_THROTTLE);
  });

  it("asks for the brake once it is all the way back", () => {
    const input = new PilotInput([createLever(-1)]);

    readFor(input, 0.5);
    expect(input.controls.airbrake).toBe(0);
    readFor(input, 1);
    expect(input.controls).toMatchObject({ throttle: 0, airbrake: 1 });
  });
});

describe("a keyboard", () => {
  const create = () => {
    const listeners = new Map<string, (event: object) => void>();
    const actions: Action[] = [];

    vi.stubGlobal("HTMLElement", vi.fn());
    vi.stubGlobal(
      "addEventListener",
      (type: string, listener: (event: object) => void) =>
        listeners.set(type, listener),
    );

    const input = new PilotInput([new Keyboard((act) => actions.push(act))]);
    const send = (type: string, code: string, more = {}): void =>
      listeners.get(type)!({ code, preventDefault: () => {}, ...more });

    return { input, actions, send };
  };

  it("moves the stick over some tenths of a second, and lets it back", () => {
    const { input, send } = create();

    send("keydown", "KeyS");
    input.read(FRAME_SECONDS);
    expect(input.controls.pitch).toBeGreaterThan(0);
    expect(input.controls.pitch).toBeLessThan(0.2);
    readFor(input, 0.5);
    expect(input.controls.pitch).toBe(1);

    send("keyup", "KeyS");
    readFor(input, 0.3);
    expect(input.controls.pitch).toBe(0);
  });

  it("launches once for a key that stays down", () => {
    const { actions, send } = create();

    send("keydown", "Enter");
    send("keydown", "Enter", { repeat: true });

    expect(actions).toEqual(["launch"]);
  });

  it("lets go of everything when the page is left", () => {
    const { input, send } = create();

    send("keydown", "Space");
    input.read(FRAME_SECONDS);
    expect(input.controls.isFiring).toBe(true);

    send("blur", "");
    input.read(FRAME_SECONDS);
    expect(input.controls.isFiring).toBe(false);
  });
});

describe("the keys of a picture that lost them", () => {
  class FakeElement {
    blur = vi.fn();
    closest = (selector: string) => (selector === ".picture" ? this : null);
  }

  const create = ({ isMouseTaken = false } = {}) => {
    const listeners = new Map<string, (event: object) => void>();
    const activeElement = new FakeElement();
    const focus = vi.fn();

    vi.stubGlobal("HTMLElement", FakeElement);
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("window", { focus });
    vi.stubGlobal("document", {
      activeElement,
      hasFocus: () => false,
      pointerLockElement: isMouseTaken ? {} : null,
    });
    vi.stubGlobal(
      "addEventListener",
      (type: string, listener: (event: object) => void) =>
        listeners.set(type, listener),
    );

    const input = new PilotInput([new Keyboard(() => {})]);
    const send = (type: string, more: object) => {
      const preventDefault = vi.fn();

      listeners.get(type)!({ preventDefault, ...more });

      return preventDefault;
    };

    return { input, activeElement, focus, send };
  };

  it("come back with a click on it", () => {
    const { activeElement, focus, send } = create();

    send("mousedown", { button: 0, target: new FakeElement() });

    expect(focus).toHaveBeenCalledOnce();
    // A button that keeps the focus would have the keys for itself
    expect(activeElement.blur).toHaveBeenCalledOnce();
  });

  it("are left where they are by a click elsewhere", () => {
    const { activeElement, focus, send } = create();

    send("mousedown", { button: 0, target: null });

    expect(focus).not.toHaveBeenCalled();
    expect(activeElement.blur).not.toHaveBeenCalled();
  });

  it("are not lost to a Tab while the picture has the mouse", () => {
    const tab = { code: "Tab", target: null };
    const flying = create({ isMouseTaken: true });

    expect(flying.send("keydown", tab)).toHaveBeenCalled();
    expect(create().send("keydown", tab)).not.toHaveBeenCalled();
  });
});

describe("a controller", () => {
  it("launches once a press, and flies by its stick", () => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0 }));
    const pad = {
      connected: true,
      mapping: "standard",
      axes: [1, -1, 0, 0],
      buttons,
    };
    const actions: Action[] = [];
    const input = new PilotInput([new Controller((act) => actions.push(act))]);

    vi.stubGlobal("navigator", { getGamepads: () => [null, pad] });
    buttons[1]!.value = 1;
    readFor(input, 0.2);
    expect(input.controls).toMatchObject({ roll: 1, pitch: -1 });
    expect(actions).toEqual(["launch"]);

    buttons[1]!.value = 0;
    input.read(FRAME_SECONDS);
    buttons[1]!.value = 1;
    input.read(FRAME_SECONDS);
    expect(actions).toHaveLength(2);
  });
});

describe("the server's words", () => {
  it("are read, and what is none of them is left out", () => {
    expect(readMessage('{"type":"hosting","code":"KEMP"}')).toEqual({
      type: "hosting",
      code: "KEMP",
    });
    expect(readMessage('{"type":"hosting"}')).toBeNull();
    expect(readMessage('{"type":"of a later server"}')).toBeNull();
    expect(readMessage("not JSON")).toBeNull();
  });
});

describe("a controller", () => {
  const create = () => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0 }));
    const actions: Action[] = [];

    vi.stubGlobal("navigator", {
      getGamepads: () => [
        { connected: true, mapping: "standard", axes: [], buttons },
      ],
    });

    const input = new PilotInput([new Controller((act) => actions.push(act))]);
    const hold = (button: number, seconds: number): void => {
      buttons[button]!.value = 1;
      readFor(input, seconds);
      buttons[button]!.value = 0;
      input.read(FRAME_SECONDS);
    };

    return { actions, hold };
  };

  it("does the first of a button that is let go of soon", () => {
    const { actions, hold } = create();

    hold(12, 0.2);
    hold(14, 0.2);
    hold(15, 0.2);
    expect(actions).toEqual(["switchWeapon", "nextTarget", "switchRadar"]);
  });

  it("sets the helmet with one that is held, and does that once", () => {
    const { actions, hold } = create();

    hold(12, 2);
    hold(14, 1);
    hold(15, 1);
    expect(actions).toEqual(["seeThrough", "nextCamera", "helmetMarks"]);
  });

  it("locks by a tap on the right stick, and not by a zoom held", () => {
    const { actions, hold } = create();

    hold(11, 0.2);
    hold(11, 2);
    expect(actions).toEqual(["lock"]);
  });

  it("does at once what a button has no second thing for", () => {
    const { actions, hold } = create();

    hold(1, 2);
    expect(actions).toEqual(["launch"]);
  });
});

describe("a controller's button that is held", () => {
  it("watches the missile until the button is let go of", () => {
    const asked: string[] = [];
    const buttons = Array.from({ length: 17 }, () => ({ value: 0 }));
    const pad = { connected: true, mapping: "standard", axes: [], buttons };
    const input = new PilotInput([
      new Controller((action, turn) => asked.push(`${action} ${turn}`)),
    ]);

    vi.stubGlobal("navigator", { getGamepads: () => [pad] });
    buttons[3]!.value = 1;
    readFor(input, 1);
    expect(asked).toEqual(["watchMissile begin"]);
    buttons[3]!.value = 0;
    input.read(FRAME_SECONDS);
    expect(asked).toEqual(["watchMissile begin", "watchMissile end"]);

    // Unplugged, it has let go as well
    buttons[3]!.value = 1;
    readFor(input, 1);
    pad.connected = false;
    input.read(FRAME_SECONDS);
    expect(asked.slice(2)).toEqual(["watchMissile begin", "watchMissile end"]);
  });
});
