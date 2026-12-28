import type { Command } from "./bindings";
import type { Action } from "./PilotInput";

/** A command lasts as long as its key is held, or until the next press. */
export const wayNames = {
  hold: "While held",
  toggle: "Until pressed again",
} as const;

export type Way = keyof typeof wayNames;

/** What can be left on, and how each of it works at first. */
export const defaultWays = {
  watchMissile: "hold",
  toggleBrake: "hold",
  lookBehind: "hold",
  zoomIn: "hold",
  lookAtFoe: "toggle",
  toggleLimiter: "toggle",
  seeThrough: "toggle",
  nightView: "toggle",
  thermalView: "toggle",
  helmetMarks: "toggle",
} as const satisfies Partial<Record<Command, Way>>;

export type WayCommand = keyof typeof defaultWays;
export type Ways = Readonly<Record<WayCommand, Way>>;

/** What a press turns on or off, and a key that is held can keep on. */
export type HoldAction = Extract<Action, WayCommand>;

export const wayCommands = Object.keys(defaultWays) as readonly WayCommand[];

export const hasWay = (command: string): command is WayCommand =>
  Object.hasOwn(defaultWays, command);

export const isHoldAction = (action: Action): action is HoldAction =>
  hasWay(action);

/** How long a key is down for its press to be a long one. */
export const LONG_SECONDS = 0.35;
