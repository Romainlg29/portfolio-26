import { FIGHT_CONTROLLERS } from "@/deck/controllers";
import { commandRows } from "../board/commandRows";
import { nameOfCode, readLayout } from "../board/keyNames";
import type { Command } from "../input/bindings";
import { useControls } from "../input/useControls";
import { isInVr } from "../vr/useVr";

/** What the hands of a pilot are on. */
export type Device = "keyboard" | "gamepad" | "touch" | "headset";

type WornName = (typeof FIGHT_CONTROLLERS)[
  | "flying"
  | "fighting"][number]["name"];

type Control = {
  commands: readonly Command[];
  /** Its name on the page of a headset's controllers */
  worn: WornName;
  /** What a thumb finds it by */
  touch: string;
};

/** What a lesson can ask a hand for. */
const controls = {
  pull: { commands: ["pitchUp"], worn: "Pitch and roll", touch: "stick back" },
  push: {
    commands: ["pitchDown"],
    worn: "Pitch and roll",
    touch: "stick ahead",
  },
  roll: {
    commands: ["rollLeft", "rollRight"],
    worn: "Pitch and roll",
    touch: "stick aside",
  },
  faster: {
    commands: ["throttleUp"],
    worn: "Throttle, rudder",
    touch: "throttle up",
  },
  slower: {
    commands: ["throttleDown"],
    worn: "Throttle, rudder",
    touch: "throttle down",
  },
  gun: { commands: ["fire"], worn: "Gun", touch: "GUN" },
} as const satisfies Readonly<Record<string, Control>>;

export type ControlName = keyof typeof controls;

const wornNames: readonly { name: string; value: string }[] = [
  ...FIGHT_CONTROLLERS.flying,
  ...FIGHT_CONTROLLERS.fighting,
];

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

/** What does it on a device: the visitor's own keys, where they changed them. */
export const nameControl = (name: ControlName, device: Device): string => {
  const { commands, worn, touch }: Control = controls[name];

  if (device === "touch") return touch;
  if (device === "headset") {
    return wornNames.find((entry) => entry.name === worn)!.value;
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
