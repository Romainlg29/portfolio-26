import { create } from "zustand";
import type { HardpointId } from "../hardpoints";
import type { ControlId } from "./controlRow";
import { FLYING_PAGES, screenSetup } from "./screenSetup";
import { flyingSeat } from "./seat";

/** What the wide screen shows: all of it at once, or one part of it large. */
export type PageId =
  | "home"
  | "overview"
  | "systems"
  | "checklist"
  | "engines"
  | "tactical"
  | "radar"
  | "infrared"
  | "defence"
  | "stores"
  | "lights"
  | "setup"
  | "dogfight";
/** In the order that the throttle's hat goes through them. */
export const PAGES: readonly PageId[] = [
  "home",
  "overview",
  "systems",
  "checklist",
  "engines",
  "tactical",
  "radar",
  "infrared",
  "defence",
  "stores",
  "lights",
  "setup",
  "dogfight",
];

/** The pages there are now. */
export const pagesShown = (): readonly PageId[] =>
  flyingSeat() ? screenSetup().pages : PAGES;

/** How far the map of the hangar shows, from the nearest. */
export const MAP_RANGES_METERS = [15, 30, 60] as const;

/** What the small one shows. */
export type SmallPageId = "horizon" | "menu" | "weapons" | "systems" | "entry";

type CockpitState = {
  page: PageId;
  /** Whether the pilot leans in to it: not to one that a switch has opened */
  isReading: boolean;
  smallPage: SmallPageId;
  mapRangeMeters: number;
  /** The place that the weapons' page is to hang something on, or none yet */
  hardpoint: HardpointId | null;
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

/**
 * Switches that are on when the jet is left, for who touches none of them:
 * nothing that radiates, which the pilot turns on once in the air. The
 * power's and the lights' own follow the jet: `powerSwitches`, `lightSwitches`.
 */
const LEFT_ON: readonly ControlId[] = [
  "anti-ice",
  "pressurization",
  "suit-vent",
  "oxygen-supply",
];

/** What the pilot has set in the cockpit. The jet itself is in its settings. */
export const useCockpit = create<CockpitState>()(() => ({
  page: "home",
  isReading: false,
  smallPage: "horizon",
  mapRangeMeters: 30,
  hardpoint: null,
  switchedOn: new Set(LEFT_ON),
  pressed: new Set(),
  knobs: {
    brightness: 0.7,
    "panel-volume": 0.5,
    "first-volume": 0.5,
    "second-volume": 0.5,
    "console-light": 0.5,
    "flood-light": 0,
    "navigation-light": 0,
    "formation-light": 0,
    "trim-roll": 0.5,
    "trim-yaw": 0.5,
    "cabin-temperature": 0.45,
    "oxygen-flow": 0.65,
    "oxygen-mixture": 0.4,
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

/** How long a switch that did nothing stays where it was thrown. */
const SPRINGS_BACK_MILLISECONDS = 260;

/** Puts a switch back off in a moment, as one the jet has refused. */
export const springOff = (id: ControlId): void =>
  void setTimeout(() => switchTo(id, false), SPRINGS_BACK_MILLISECONDS);

export const pressTo = (id: ControlId, isDown: boolean): void =>
  useCockpit.setState(({ pressed }) => ({
    pressed: withOrWithout(pressed, id, isDown),
  }));

/** Writes a line on the screens, which is also read out. */
export const say = (message: string): void => useCockpit.setState({ message });

/** Whether a page is there now: none of the ground's is in the air. */
const canShow = (page: PageId): boolean =>
  !flyingSeat() || FLYING_PAGES.includes(page);

/** Opens a page, and leaves the screen as it is for one that is not there. */
export const showPage = (page: PageId): void => {
  if (!canShow(page)) return;

  useCockpit.setState(({ isReading }) => ({
    page,
    focusedTile: null,
    // A page opens on its first question
    hardpoint: null,
    isReading: isReading && page !== "home",
  }));
};

/** The same for who asked for it on the screen itself, and is to read it. */
export const readPage = (page: PageId): void => {
  if (!canShow(page)) return;

  showPage(page);
  useCockpit.setState({ isReading: page !== "home" });
};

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
