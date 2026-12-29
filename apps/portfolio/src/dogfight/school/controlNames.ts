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
    worn: "Hold the stick",
    motion: "back",
    touch: "stick back",
  },
  push: {
    commands: ["pitchDown"],
    worn: "Hold the stick",
    motion: "ahead",
    touch: "stick ahead",
  },
  roll: {
    commands: ["rollLeft", "rollRight"],
    worn: "Hold the stick",
    motion: "aside",
    touch: "stick aside",
  },
  faster: {
    commands: ["throttleUp"],
    worn: "Hold the throttle",
    motion: "ahead",
    touch: "throttle up",
  },
  slower: {
    commands: ["throttleDown"],
    worn: "Hold the throttle",
    motion: "back",
    touch: "throttle down",
  },
  gun: { commands: ["fire"], worn: "Fire, launch", touch: "the gun's key" },
  missile: {
    commands: ["launch"],
    worn: "Fire, launch",
    touch: "the missile's key",
  },
  weapon: {
    commands: ["switchWeapon"],
    worn: "Gun, radar, heat",
    touch: "Heat missile, behind the dots",
  },
  lock: {
    commands: ["lock"],
    worn: "Lock, or drop it",
    touch: "the brackets",
  },
  look: {
    commands: ["lookAtFoe"],
    worn: "Lock, or drop it",
    wornWords: "your head",
    touch: "the eye",
  },
  flares: {
    commands: ["releaseDecoy"],
    worn: "Flares",
    touch: "the flares' key",
  },
  chaff: {
    commands: ["releaseChaff"],
    worn: "Chaff",
    touch: "the chaff's key",
  },
  limiter: {
    commands: ["toggleLimiter"],
    worn: "AoA limiter",
    touch: "AoA limiter, behind the dots",
  },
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

const SAME = "The same";

/** On a headset's controllers. "The same, held" is held of the entry before. */
const nameWorn = (name: WornName): string => {
  const place = wornNames.findIndex((entry) => entry.name === name);
  const { value } = wornNames[place]!;

  return value.startsWith(SAME)
    ? value.replace(SAME, wornNames[place - 1]!.value)
    : value;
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
