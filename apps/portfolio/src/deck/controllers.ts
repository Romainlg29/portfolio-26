import { create } from "zustand";
import type { BoardEntry, BoardKey } from "./board";

/** What the buttons do for a hand that holds the stick, or the throttle. */
export const FIGHT_HINTS = {
  right: [
    { name: "Fire, launch", value: "Trigger" },
    { name: "Gun, radar, heat", value: "A" },
    { name: "Watch the missile", value: "A, held" },
    { name: "Lock what you look at", value: "B" },
    { name: "Next target", value: "B, held" },
    { name: "Night, then thermal", value: "Stick, held" },
  ],
  left: [
    { name: "Flares", value: "Trigger" },
    { name: "Chaff", value: "Held" },
    { name: "Air brake", value: "X" },
    { name: "AoA limiter", value: "X, held" },
    { name: "Radar", value: "Y" },
    { name: "DAS view", value: "Y, held" },
  ],
} as const satisfies Record<"left" | "right", readonly BoardEntry[]>;

/** The parked jet lets nothing go. */
export const SEAT_HINTS = {
  right: [
    { name: "Roll and pitch", value: "Lean" },
    { name: "Climb out", value: "B" },
    { name: "Recentre", value: "Stick" },
  ],
  left: [
    { name: "Throttle", value: "Push" },
    { name: "Pedals", value: "Stick" },
    { name: "Climb out", value: "Y" },
  ],
} as const satisfies Record<"left" | "right", readonly BoardEntry[]>;

/** What a headset's controllers do in a fight, by the kinds the menu has. */
export const FIGHT_CONTROLLERS = {
  flying: [
    { name: "Hold the stick", value: "Right grip" },
    { name: "Hold the throttle", value: "Left grip" },
    { name: "Fly by thumb", value: "Right stick" },
    { name: "Throttle, rudder", value: "Left stick" },
    { name: "Air brake", value: "Left grip + X" },
    { name: "AoA limiter", value: "The same, held" },
  ],
  fighting: [
    { name: "Fire, launch", value: "Right grip + trigger" },
    { name: "Gun, radar, heat", value: "Right grip + A" },
    { name: "Watch the missile", value: "The same, held" },
    { name: "Lock, or drop it", value: "Right grip + B" },
    { name: "Next target", value: "The same, held" },
    { name: "Flares", value: "Left grip + trigger" },
    { name: "Chaff", value: "The same, held" },
    { name: "Radar", value: "Left grip + Y" },
  ],
  view: [
    { name: "Centre the view", value: "Either stick pressed" },
    { name: "Night, then thermal", value: "Right stick, held" },
    { name: "Helmet symbology", value: "Left stick, held" },
    { name: "DAS view", value: "Left grip + Y, held" },
  ],
  utility: [
    { name: "This menu", value: "B or Y" },
    { name: "Pause a replay", value: "A or X" },
    { name: "Button or screen", value: "Touch it" },
    { name: "Switch, guard, lever", value: "Grip it, and move" },
    { name: "Knob", value: "Grip it, and turn" },
    { name: "Eject", value: "Grip it, and pull" },
    { name: "From afar", value: "Point, trigger" },
  ],
} as const satisfies Record<string, readonly BoardEntry[]>;

const IN_HANGAR: readonly BoardEntry[] = [
  { name: "Press a thing", value: "Touch it" },
  { name: "The same, from afar", value: "Point, trigger" },
  { name: "Switch or knob", value: "Grip it, and move" },
  { name: "Change a store", value: "Its diamond, trigger" },
  { name: "Go back", value: "B or Y" },
  { name: "Stand elsewhere", value: "Stick ahead, let go" },
  { name: "Turn", value: "Right stick" },
  { name: "Round the jet", value: "Left stick" },
  { name: "Recentre", value: "Stick pressed" },
  { name: "Hold stick, throttle", value: "Grips squeezed" },
  { name: "Move the seat", value: "Plates on the right" },
];

const PAGES = {
  hangar: { name: "Hangar", entries: IN_HANGAR },
  flying: { name: "Flying", entries: FIGHT_CONTROLLERS.flying },
  fighting: { name: "Fighting", entries: FIGHT_CONTROLLERS.fighting },
  view: { name: "View", entries: FIGHT_CONTROLLERS.view },
  utility: { name: "Utility", entries: FIGHT_CONTROLLERS.utility },
} as const;

type ControllerPage = keyof typeof PAGES;

const KEY = "controllers-";
/** Leads back to the choice of a fight. */
export const SHUT_CONTROLLERS = `${KEY}shut`;

const names = Object.keys(PAGES) as ControllerPage[];

/**
 * Which part of the controllers' page the jet's screen shows, or null. In a
 * headset the hangar has that page itself: the dogfight's own would end VR.
 */
export const useControllers = create<{ shown: ControllerPage | null }>()(
  () => ({ shown: null }),
);

/** The parts of the page, the one that is shown lit. */
export const controllerKeys = (
  shown: ControllerPage,
): readonly (BoardKey & { id: string })[] =>
  names.map((name) => ({
    id: `${KEY}${name}`,
    name: PAGES[name].name,
    isOn: name === shown,
  }));

export const controllersOf = (shown: ControllerPage): readonly BoardEntry[] =>
  PAGES[shown].entries;

export const openControllers = (): void =>
  useControllers.setState({ shown: "hangar" });

/** @returns Whether the key was one of this page's */
export const pressControllers = (id: string): boolean => {
  if (!id.startsWith(KEY)) return false;

  const shown = names.find((name) => id === `${KEY}${name}`) ?? null;

  useControllers.setState({ shown });

  return true;
};
