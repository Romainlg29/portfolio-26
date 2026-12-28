import { Euler, Quaternion } from "three";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { STEP_SECONDS } from "@/dogfight/flight/OwnJet";
import {
  bind,
  commandOn,
  commands,
  defaultBindings,
  MOST_CODES,
  unbind,
} from "@/dogfight/input/bindings";
import { Keyboard } from "@/dogfight/input/Keyboard";
import { type Action, PilotInput } from "@/dogfight/input/PilotInput";
import { parseControls, useControls } from "@/dogfight/input/useControls";
import { commandRows } from "@/dogfight/menu/controls/commandRows";
import { nameOfCode } from "@/dogfight/menu/controls/keyNames";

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

  it("take a key from what it was on before", () => {
    const changed = bind(defaultBindings, "releaseDecoy", {
      code: "KeyV",
      place: 0,
    });

    expect(changed.releaseDecoy).toEqual(["KeyV"]);
    expect(changed.lookAtFoe).toEqual([]);
    expect(commandOn(changed, "KeyX")).toBeNull();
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
    for (const code of ["Escape", "Tab", "MetaLeft", ""]) {
      expect(bind(defaultBindings, "fire", { code, place: 0 })).toBe(
        defaultBindings,
      );
    }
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
    expect(nameOfCode("Mouse3", null)).toBe("Mouse 4");
    expect(nameOfCode("Numpad4", null)).toBe("Numpad 4");
  });
});

describe("keys and buttons", () => {
  it("do what they were put on, from the next press", () => {
    const send = createPage();
    const actions: Action[] = [];
    const input = new PilotInput([new Keyboard((act) => actions.push(act))]);

    useControls.getState().bind("launch", "KeyL", 0);
    useControls.getState().bind("fire", "Mouse4", 0);
    send("keydown", { code: "KeyL" });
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
