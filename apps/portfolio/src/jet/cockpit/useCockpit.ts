import { create } from "zustand";
import type { HardpointId } from "../hardpoints";
import type { ControlId } from "./controls";

/** What the wide screen shows: all of it at once, or one part of it large. */
export type PageId =
  | "overview"
  | "systems"
  | "checklist"
  | "tactical"
  | "radar"
  | "infrared"
  | "defence"
  | "stores"
  | "lights";
/** In the order of their tabs, which the throttle's hat goes through. */
export const PAGES: readonly PageId[] = [
  "overview",
  "systems",
  "checklist",
  "tactical",
  "radar",
  "infrared",
  "defence",
  "stores",
  "lights",
];

/** What the small one shows. */
export type SmallPageId = "horizon" | "menu" | "weapons" | "systems";

/** How far the map shows, from the nearest. */
export const MAP_RANGES_METERS = [15, 30, 60] as const;

type CockpitState = {
  page: PageId;
  smallPage: SmallPageId;
  mapRangeMeters: number;
  /** The hardpoint the stores' page is on */
  hardpoint: HardpointId;
  /** What is switched on, guards that are up included */
  switchedOn: ReadonlySet<ControlId>;
  /** Buttons that are down now */
  pressed: ReadonlySet<ControlId>;
  /** Where each knob is, 0 to 1 */
  knobs: Readonly<Partial<Record<ControlId, number>>>;
  /** The control under the pointer, or that the keyboard is on */
  active: ControlId | null;
  /** The control the screens show the place of, for a while */
  pointedOut: ControlId | null;
  /** The control the keyboard came to, for the head to turn to it */
  sought: ControlId | null;
  /** The place on the wide screen the keyboard is on */
  focusedTile: string | null;
  /** What the last press did, in the jet's words */
  message: string;
  /** Whether the stick and the pedals go back to neutral */
  isLetGo: boolean;
};

/** What the pilot has set in the cockpit. The jet itself is in its settings. */
export const useCockpit = create<CockpitState>()(() => ({
  page: "overview",
  smallPage: "horizon",
  mapRangeMeters: 30,
  hardpoint: "bay-1",
  switchedOn: new Set(["radar"]),
  pressed: new Set(),
  knobs: {
    brightness: 0.7,
    "panel-volume": 0.5,
    "first-volume": 0.5,
    "second-volume": 0.5,
  },
  active: null,
  pointedOut: null,
  sought: null,
  focusedTile: null,
  message: "",
  isLetGo: false,
}));

export const isOn = (id: ControlId): boolean =>
  useCockpit.getState().switchedOn.has(id);

const withOrWithout = (
  set: ReadonlySet<ControlId>,
  id: ControlId,
  isIn: boolean,
): ReadonlySet<ControlId> => {
  const others = [...set].filter((other) => other !== id);

  return new Set(isIn ? [...others, id] : others);
};

export const switchTo = (id: ControlId, isIn: boolean): void =>
  useCockpit.setState(({ switchedOn }) => ({
    switchedOn: withOrWithout(switchedOn, id, isIn),
  }));

export const pressTo = (id: ControlId, isDown: boolean): void =>
  useCockpit.setState(({ pressed }) => ({
    pressed: withOrWithout(pressed, id, isDown),
  }));

/** Writes a line on the screens, which is also read out. */
export const say = (message: string): void => useCockpit.setState({ message });

export const showPage = (page: PageId): void =>
  useCockpit.setState({ page, focusedTile: null });

/** The next range of the map, in or out, as far as there is one. */
export const changeRange = (step: 1 | -1): void =>
  useCockpit.setState(({ mapRangeMeters }) => {
    const index = MAP_RANGES_METERS.findIndex(
      (range) => range === mapRangeMeters,
    );

    return {
      mapRangeMeters: MAP_RANGES_METERS[index + step] ?? mapRangeMeters,
    };
  });
