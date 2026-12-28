import { Euler, Quaternion } from "three";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { STEP_SECONDS } from "@/dogfight/flight/OwnJet";
import {
  bind,
  canBind,
  commandsOn,
  commands,
  defaultBindings,
  MOST_CODES,
  pressMade,
  unbind,
} from "@/dogfight/input/bindings";
import { Keyboard } from "@/dogfight/input/Keyboard";
import { PressReader } from "@/dogfight/input/PressReader";
import { type Action, PilotInput } from "@/dogfight/input/PilotInput";
import { parseControls, useControls } from "@/dogfight/input/useControls";
import { commandRows } from "@/dogfight/board/commandRows";
import { nameOfCode } from "@/dogfight/board/keyNames";

/** A page whose picture is under the mouse, and what it listens to. */
const createPage = () => {
  const listeners = new Map<string, (event: object) => void>();
  const listen = (type: string, listener: (event: object) => void) =>
    listeners.set(type, listener);

  class Picture {
    closest = (names: string) => (names === ".picture" ? this : null);
  }

  vi.stubGlobal("HTMLElement", Picture);
  vi.stubGlobal("WheelEvent", { DOM_DELTA_PIXEL: 0 });
  vi.stubGlobal("addEventListener", listen);
  vi.stubGlobal("Element", vi.fn());
  vi.stubGlobal("document", { activeElement: null, hasFocus: () => true });

  return (type: string, event: object): void =>
    listeners.get(type)!({
      preventDefault: () => {},
      target: new Picture(),
      ...event,
    });
};

beforeEach(() => useControls.getState().reset());
afterEach(() => vi.unstubAllGlobals());

describe("the bindings", () => {
  it("have each command at first, and no key on two", () => {
    const codes = commands.flatMap((command) => defaultBindings[command]);

    expect(new Set(codes).size).toBe(codes.length);
    expect(commandRows.map(({ command }) => command).sort()).toEqual(
      [...commands].sort(),
    );
  });

  it("let several commands share a key", () => {
    const changed = bind(defaultBindings, "releaseDecoy", {
      code: "KeyV",
      place: 0,
    });

    expect(changed.releaseDecoy).toEqual(["KeyV"]);
    expect(commandsOn(changed, "KeyV")).toEqual(["releaseDecoy", "lookAtFoe"]);
    expect(commandsOn(changed, "KeyX")).toEqual([]);
  });

  it("add a key, up to a few, and take one off", () => {
    const two = bind(defaultBindings, "fire", { code: "Mouse4", place: 9 });

    expect(two.fire).toEqual(["Space", "Mouse4"]);
    const full = ["KeyL", "KeyM", "KeyN"].reduce(
      (bindings, code) => bind(bindings, "fire", { code, place: 9 }),
      two,
    );

    expect(full.fire).toHaveLength(MOST_CODES);
    expect(unbind(two, "fire", "Space").fire).toEqual(["Mouse4"]);
  });

  it("leave the browser's own keys alone", () => {
    for (const code of ["Escape", "Tab", "MetaLeft", "", "Alt+Tab"]) {
      expect(bind(defaultBindings, "fire", { code, place: 0 })).toBe(
        defaultBindings,
      );
    }
  });
});

describe("a combination", () => {
  it("is written one way only", () => {
    expect(canBind("Control+Alt+KeyX")).toBe(true);
    for (const press of [
      "Alt+Control+KeyX",
      "Alt+",
      "Hyper+KeyX",
      "Alt+AltLeft",
    ]) {
      expect(canBind(press)).toBe(false);
    }
  });

  it("counts before the key alone, and gives way to it with nothing held", () => {
    const bindings = bind(defaultBindings, "eject", {
      code: "Alt+KeyX",
      place: 0,
    });

    expect(pressMade(bindings, "KeyX", new Set(["Alt"]))).toBe("Alt+KeyX");
    expect(pressMade(bindings, "KeyX", new Set())).toBe("KeyX");
    expect(pressMade(bindings, "KeyX", new Set(["Shift"]))).toBe("KeyX");
    expect(pressMade(bindings, "Semicolon", new Set(["Alt"]))).toBeNull();
  });

  it("is chosen by holding Alt and pressing a key, or Alt by itself", () => {
    const reader = new PressReader();

    expect(reader.down("AltRight")).toBeNull();
    expect([...reader.held]).toEqual(["Alt"]);
    expect(reader.down("KeyX")).toBe("Alt+KeyX");
    expect(new PressReader().down("KeyX")).toBe("KeyX");
    expect(reader.up("AltRight")).toBe("AltRight");
    expect(reader.held.size).toBe(0);
  });

  it("is kept between visits", () => {
    const kept = { bindings: { fire: ["Alt+KeyX"], eject: ["Alt+KeyX"] } };

    expect(parseControls(JSON.stringify(kept)).bindings).toMatchObject(
      kept.bindings,
    );
  });
});

describe("the kept controls", () => {
  it("keep what is sound, and have the rest as at first", () => {
    expect(
      parseControls(
        JSON.stringify({
          bindings: { fire: ["Semicolon"] },
          isLookUpInverted: true,
          isLookAsideInverted: "nonsense",
        }),
      ),
    ).toEqual({
      bindings: { ...defaultBindings, fire: ["Semicolon"] },
      mouseSpeed: 1,
      isLookUpInverted: true,
      isLookAsideInverted: false,
      isVibrationOn: null,
    });
  });

  it.each([null, "not JSON", "null", "[]", '{"bindings":{"fire":[4]}}'])(
    "are as at first after %s",
    (text) => {
      expect(parseControls(text)).toMatchObject({
        bindings: defaultBindings,
        isLookUpInverted: false,
      });
    },
  );
});

describe("controls kept by an older page", () => {
  it("lose only what is no command any more", () => {
    const { bindings } = parseControls(
      JSON.stringify({
        bindings: { fire: ["Semicolon"], lookRound: ["Mouse0"] },
      }),
    );

    expect(bindings).toEqual({ ...defaultBindings, fire: ["Semicolon"] });
  });

  it("keep their keys from what is new", () => {
    const { bindings } = parseControls(
      JSON.stringify({ bindings: { fire: ["KeyH"] } }),
    );

    expect(bindings.fire).toEqual(["KeyH"]);
    expect(bindings.toggleBrake).toEqual([]);
  });
});

describe("a drag", () => {
  it("looks down as it goes down", () => {
    const head = new HeadLook();
    const demand = { ...new PilotInput([]).demand };

    head.drag(0, 100);
    head.turn(demand, new Quaternion(), null, 1);

    expect(new Euler().setFromQuaternion(head.attitude, "YXZ").x).toBeLessThan(
      -0.3,
    );
  });
});

describe("a key's name", () => {
  it("is what is written on it", () => {
    const azerty = new Map([["KeyW", "z"]]);

    expect(nameOfCode("KeyW", azerty)).toBe("Z");
    expect(nameOfCode("KeyW", null)).toBe("W");
    expect(nameOfCode("Control+Alt+KeyW", azerty)).toBe("Ctrl + Alt + Z");
    expect(nameOfCode("Mouse3", null)).toBe("Mouse 4");
    expect(nameOfCode("Numpad4", null)).toBe("Num 4");
  });
});

describe("keys and buttons", () => {
  it("do what they were put on, from the next press", () => {
    const send = createPage();
    const actions: Action[] = [];
    const input = new PilotInput([new Keyboard((act) => actions.push(act))]);

    useControls.getState().bind("launch", "Semicolon", 0);
    useControls.getState().bind("fire", "Mouse4", 0);
    send("keydown", { code: "Semicolon" });
    send("keydown", { code: "Enter" });
    send("mousedown", { button: 4 });
    input.read(STEP_SECONDS);

    expect(actions).toEqual(["launch"]);
    expect(input.controls.isFiring).toBe(true);
  });

  it("fly on while Ctrl is held for one of them, and else leave it alone", () => {
    const send = createPage();
    const input = new PilotInput([new Keyboard(() => {})]);

    send("keydown", { code: "Space", ctrlKey: true });
    input.read(STEP_SECONDS);
    expect(input.controls.isFiring).toBe(false);

    useControls.getState().bind("throttleDown", "ControlLeft", 0);
    send("keydown", { code: "ControlLeft", ctrlKey: true });
    send("keydown", { code: "Space", ctrlKey: true });
    input.read(STEP_SECONDS);
    expect(input.controls.isFiring).toBe(true);
    expect(input.demand.lever).toBe(-1);

    send("keyup", { code: "ControlLeft" });
    input.read(STEP_SECONDS);
    expect(input.demand.lever).toBe(0);
  });
});

describe("shared keys and combinations", () => {
  it("release chaff and flares together by one key", () => {
    const send = createPage();
    const actions: Action[] = [];

    void new Keyboard((act) => actions.push(act));
    useControls.getState().bind("releaseChaff", "KeyX", 0);
    send("keydown", { code: "KeyX" });

    expect(actions).toEqual(["releaseDecoy", "releaseChaff"]);
  });

  it("do what Alt and a key are on, until that key is let go of", () => {
    const send = createPage();
    const actions: Action[] = [];
    const input = new PilotInput([new Keyboard((act) => actions.push(act))]);

    useControls.getState().bind("fire", "Alt+KeyX", 0);
    send("keydown", { code: "AltLeft", altKey: true });
    send("keydown", { code: "KeyX", altKey: true });
    // The others fly on meanwhile
    send("keydown", { code: "KeyF", altKey: true });
    send("keyup", { code: "AltLeft" });
    input.read(STEP_SECONDS);
    expect(actions).toEqual([]);
    expect(input.controls.isFiring).toBe(true);
    expect(input.demand.lever).toBe(-1);

    send("keyup", { code: "KeyX" });
    input.read(STEP_SECONDS);
    expect(input.controls.isFiring).toBe(false);
  });

  it("know Alt and the wheel, and Shift and the wheel turned sideways", () => {
    const send = createPage();
    const input = new PilotInput([new Keyboard(() => {})]);

    useControls.getState().bind("zoomIn", "Shift+WheelUp", 0);
    send("wheel", { deltaX: 0, deltaY: -100, deltaMode: 0 });
    input.read(STEP_SECONDS);
    expect(input.demand.isZooming).toBe(false);
    for (let i = 0; i < 10; i += 1) input.read(STEP_SECONDS);

    send("wheel", { deltaX: -100, deltaY: 0, deltaMode: 0, shiftKey: true });
    input.read(STEP_SECONDS);
    expect(input.demand.isZooming).toBe(true);
    for (let i = 0; i < 10; i += 1) input.read(STEP_SECONDS);
    expect(input.demand.isZooming).toBe(false);
  });

  it("have the wheel move the throttle by a notch", () => {
    const send = createPage();
    const input = new PilotInput([new Keyboard(() => {})]);
    const before = input.controls.throttle;

    useControls.getState().bind("throttleDown", "WheelDown", 1);
    send("wheel", { deltaY: 100, deltaMode: 0 });
    for (let i = 0; i < 60; i += 1) input.read(STEP_SECONDS);

    expect(input.controls.throttle).toBeLessThan(before - 0.05);
    expect(input.controls.throttle).toBeGreaterThan(before - 0.15);
  });
});
