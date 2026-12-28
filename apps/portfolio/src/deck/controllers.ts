import { create } from "zustand";
import type { BoardEntry, BoardKey } from "./board";

/** What a headset's controllers do in a fight, by the kinds the menu has. */
export const FIGHT_CONTROLLERS = {
  flying: [
    { name: "Pitch and roll", value: "Right stick" },
    { name: "Throttle, rudder", value: "Left stick" },
    { name: "Hold stick, throttle", value: "Grips squeezed" },
    { name: "Air brake", value: "Lever back at idle" },
    { name: "AoA limiter", value: "Left stick pressed" },
  ],
  fighting: [
    { name: "Gun", value: "Right trigger" },
    { name: "Missile", value: "A" },
    { name: "Lock, or drop it", value: "Left trigger" },
    { name: "Watch the missile", value: "A, held" },
    { name: "Put its picture away", value: "Touch it, trigger" },
    { name: "Other missile", value: "B" },
    { name: "Flares", value: "X" },
    { name: "Chaff", value: "X, held" },
    { name: "Radar", value: "Y, held" },
  ],
  view: [
    { name: "Centre the view", value: "Right stick pressed" },
    { name: "Night, then thermal", value: "The same, held" },
    { name: "DAS view", value: "B, held" },
    { name: "Helmet symbology", value: "Left stick, held" },
  ],
  utility: [
    { name: "This menu", value: "Y" },
    { name: "Switch or screen", value: "Touch, trigger" },
    { name: "Red guard, handle", value: "Left trigger, held" },
  ],
} as const satisfies Record<string, readonly BoardEntry[]>;

const IN_HANGAR: readonly BoardEntry[] = [
  { name: "Press what you point at", value: "Trigger" },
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
