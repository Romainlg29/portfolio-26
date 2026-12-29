import { commandRows } from "../board/commandRows";
import { nameOfCode, readLayout } from "../board/keyNames";
import type { Command } from "../input/bindings";
import { useControls } from "../input/useControls";
import {
  isWornAction,
  nameOfPress,
  nameOnHand,
  partOf,
  pressesOf,
  sideOf,
  type WornAction,
} from "../input/wornBindings";
import { isInVr } from "../vr/useVr";

/** What the hands of a pilot are on. */
export type Device = "keyboard" | "gamepad" | "touch" | "headset";

/** A hand on its lever, or what the pilot has put on a button. */
type Worn = "Right grip" | "Left grip" | WornAction;

type Control = {
  commands: readonly Command[];
  /** What does it on a headset's controllers */
  worn: Worn;
  /** What a headset has instead of a button for it */
  wornWords?: string;
  /** Which way that hand goes with it */
  motion?: string;
  /** What a thumb finds it by */
  touch: string;
};

/** What a lesson can ask a hand for. */
const controls = {
  pull: {
    commands: ["pitchUp"],
    worn: "Right grip",
    motion: "back",
    touch: "stick back",
  },
  push: {
    commands: ["pitchDown"],
    worn: "Right grip",
    motion: "ahead",
    touch: "stick ahead",
  },
  roll: {
    commands: ["rollLeft", "rollRight"],
    worn: "Right grip",
    motion: "aside",
    touch: "stick aside",
  },
  faster: {
    commands: ["throttleUp"],
    worn: "Left grip",
    motion: "ahead",
    touch: "throttle up",
  },
  slower: {
    commands: ["throttleDown"],
    worn: "Left grip",
    motion: "back",
    touch: "throttle down",
  },
  gun: { commands: ["fire"], worn: "fire", touch: "the gun's key" },
  missile: {
    commands: ["launch"],
    worn: "fire",
    touch: "the missile's key",
  },
  weapon: {
    commands: ["switchWeapon"],
    worn: "nextArm",
    touch: "Heat missile, behind the dots",
  },
  lock: {
    commands: ["lock"],
    worn: "lock",
    touch: "the brackets",
  },
  look: {
    commands: ["lookAtFoe"],
    worn: "lock",
    wornWords: "your head",
    touch: "the eye",
  },
  flares: {
    commands: ["releaseDecoy"],
    worn: "releaseDecoy",
    touch: "the flares' key",
  },
  chaff: {
    commands: ["releaseChaff"],
    worn: "releaseChaff",
    touch: "the chaff's key",
  },
  limiter: {
    commands: ["toggleLimiter"],
    worn: "toggleLimiter",
    touch: "AoA limiter, behind the dots",
  },
} as const satisfies Readonly<Record<string, Control>>;

export type ControlName = keyof typeof controls;

const hasGamepad = (): boolean =>
  navigator.getGamepads?.().some((pad) => pad?.connected === true) ?? false;

/** What the pilot flies by just now. */
export const readDevice = (): Device => {
  if (isInVr()) return "headset";
  if (hasGamepad()) return "gamepad";

  return matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard";
};

const nameOnKeyboard = (command: Command): string => {
  const [press] = useControls.getState().bindings[command];

  return press === undefined ? "no key yet" : nameOfCode(press, readLayout());
};

/** "Right grip + trigger": all but a thumbstick wants its hand's grip squeezed. */
const nameWorn = (worn: Worn): string => {
  if (!isWornAction(worn)) return worn;

  const [press] = pressesOf(useControls.getState().worn, worn);

  if (press === undefined) return "no button yet";
  if (partOf(press.button) === "stick") return nameOfPress(press);

  const name = nameOnHand(press);
  const grip = sideOf(press.button) === "left" ? "Left grip" : "Right grip";

  return `${grip} + ${name.replace("Trigger", "trigger")}`;
};

/** What does it on a device: the visitor's own keys, where they changed them. */
export const nameControl = (name: ControlName, device: Device): string => {
  const { commands, worn, wornWords, motion, touch }: Control = controls[name];

  if (device === "touch") return touch;
  if (device === "headset") {
    const press = wornWords ?? nameWorn(worn);

    return motion === undefined ? press : `${press} ${motion}`;
  }

  const names = commands.map((command) =>
    device === "keyboard"
      ? nameOnKeyboard(command)
      : commandRows.find((row) => row.command === command)!.controller,
  );

  return [...new Set(names)].join(" / ");
};

const SLOT = /\{(\w+)\}/g;

const isControl = (word: string): word is ControlName => word in controls;

/** Writes the names of the controls into a sentence: "Pull with {pull}". */
export const nameControls = (words: string, device: Device): string => {
  const named = words.replaceAll(SLOT, (slot, word: string) =>
    isControl(word) ? nameControl(word, device) : slot,
  );

  return named.charAt(0).toUpperCase() + named.slice(1);
};
