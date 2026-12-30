import { create } from "zustand";
import {
  nameOfPress,
  nameOnHand,
  pressesOf,
  sideOf,
  type WornAction,
  wornActions,
  wornPresses,
  type WornSide,
} from "@/dogfight/input/wornBindings";
import { useControls } from "@/dogfight/input/useControls";
import type { BoardEntry, BoardKey } from "./board";
import { shutWornKeys, WORN_KEYS } from "./wornKeys";

/** What the thumbsticks do for hands that hold both levers. */
const STICK_HINTS = {
  left: { name: "Screen cursor", value: "Stick" },
  right: { name: "Rudder", value: "Stick" },
} as const satisfies Record<WornSide, BoardEntry>;

/**
 * What the buttons do for a hand that holds the stick, or the throttle. That a
 * stick pressed centres the view goes without saying.
 */
export const fightHints = (side: WornSide): readonly BoardEntry[] => {
  const { worn } = useControls.getState();

  const presses = wornPresses
    .filter(({ button }) => sideOf(button) === side)
    .flatMap((press) =>
      worn[press.button][press.way]
        .filter((action) => action !== "centerLook")
        .map((action) => ({
          name: wornActions[action],
          value: nameOnHand(press),
        })),
    );

  return [...presses, STICK_HINTS[side]];
};

/** The parked jet lets nothing go. */
export const SEAT_HINTS = {
  right: [
    { name: "Roll and pitch", value: "Lean" },
    { name: "Climb out", value: "B" },
    { name: "Pedals", value: "Stick" },
    { name: "Recentre", value: "Stick pressed" },
  ],
  left: [
    { name: "Throttle", value: "Push" },
    { name: "Screen cursor", value: "Stick" },
    { name: "Pick on screen", value: "Stick pressed" },
    { name: "Climb out", value: "Y" },
  ],
} as const satisfies Record<"left" | "right", readonly BoardEntry[]>;

/** What is the same whatever the pilot puts on the buttons. */
export const FIXED_CONTROLS = {
  flying: [
    { name: "Hold the stick", value: "Right grip" },
    { name: "Hold the throttle", value: "Left grip" },
    { name: "Fly by thumb", value: "Right stick" },
    { name: "Throttle, rudder", value: "Left stick" },
    { name: "Screen cursor", value: "Left grip + stick" },
    { name: "Rudder, gripping", value: "Right grip + stick" },
  ],
  jet: [],
  fighting: [],
  view: [],
  utility: [
    { name: "This menu", value: "B or Y, no grip" },
    { name: "Pause a replay", value: "A or X" },
    { name: "Button or screen", value: "Touch it" },
    { name: "Switch, guard, lever", value: "Grip it, and move" },
    { name: "Knob", value: "Grip it, and turn" },
    { name: "Eject", value: "Grip it, and pull" },
    { name: "From afar", value: "Point, trigger" },
  ],
} as const satisfies Record<string, readonly BoardEntry[]>;

type FightPage = keyof typeof FIXED_CONTROLS;

/** On which page each action is told of. */
const ACTIONS_OF: Readonly<Record<FightPage, readonly WornAction[]>> = {
  flying: [],
  jet: ["toggleBrake", "toggleGear", "toggleLimiter", "putOutFire"],
  fighting: [
    "fire",
    "launch",
    "nextArm",
    "showMissile",
    "lock",
    "nextTarget",
    "nearestTarget",
    "releaseDecoy",
    "releaseChaff",
    "switchRadar",
    "pickOnScreen",
  ],
  view: [
    "centerLook",
    "nextCamera",
    "nightView",
    "thermalView",
    "seeThrough",
    "helmetMarks",
  ],
  utility: ["openMenu"],
};

/** What a headset's controllers do in a fight, by the kinds the menu has. */
export const fightControllers = (page: FightPage): readonly BoardEntry[] => {
  const { worn } = useControls.getState();

  return [
    ...FIXED_CONTROLS[page],
    ...ACTIONS_OF[page].flatMap((action) => {
      const presses = pressesOf(worn, action);

      return presses.length === 0
        ? []
        : [
            {
              name: wornActions[action],
              value: presses.map((press) => nameOfPress(press)).join(" / "),
            },
          ];
    }),
  ];
};

const GRIP_LINE =
  "Triggers and letters work while their hand grips the stick or the throttle.";

/** What is said over the buttons of a fight, where any of them wants a grip. */
export const gripLines = (page: ControllerPage): readonly string[] =>
  page === "hangar" || page === "utility" ? [] : [GRIP_LINE];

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
  { name: "Screen cursor", value: "Left grip + stick" },
  { name: "Move the seat", value: "Plates on the right" },
];

const PAGES = {
  hangar: "Hangar",
  flying: "Flying",
  jet: "Jet",
  fighting: "Fighting",
  view: "View",
  utility: "Utility",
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
): readonly (BoardKey & { id: string })[] => [
  ...names.map((name) => ({
    id: `${KEY}${name}`,
    name: PAGES[name],
    isOn: name === shown,
  })),
  WORN_KEYS,
];

export const controllersOf = (shown: ControllerPage): readonly BoardEntry[] =>
  shown === "hangar" ? IN_HANGAR : fightControllers(shown);

export const openControllers = (): void => {
  shutWornKeys();
  useControllers.setState({ shown: "hangar" });
};

/** @returns Whether the key was one of this page's */
export const pressControllers = (id: string): boolean => {
  if (!id.startsWith(KEY)) return false;

  const shown = names.find((name) => id === `${KEY}${name}`) ?? null;

  useControllers.setState({ shown });

  return true;
};
