import { create } from "zustand";
import {
  canPut,
  nameOfPress,
  nameOnHand,
  pressesOf,
  sideOf,
  type WornAction,
  wornActionIds,
  wornActions,
  type WornPress,
  wornPresses,
  type WornSide,
  wornSides,
} from "@/dogfight/input/wornBindings";
import { useControls } from "@/dogfight/input/useControls";
import type { Board, BoardKey } from "./board";

const KEY = "worn-";
const SHUT = `${KEY}shut`;
const CANCEL = `${KEY}cancel`;
const RESET = `${KEY}reset`;
const PRESS = `${KEY}press-`;
const HAND = `${KEY}hand-`;
const PUT = `${KEY}put-`;
const NOTHING = "nothing";

const HAND_NAMES: Readonly<Record<WornSide, string>> = {
  left: "Left hand",
  right: "Right hand",
};

type WornKeys = {
  isOpen: boolean;
  /** Whose buttons are shown */
  side: WornSide;
  /** What is to be given another action, or null while that is chosen */
  press: WornPress | null;
  /** What the last change did */
  note: string;
};

/**
 * The page that changes what the buttons of a headset's controllers do. The
 * hangar and the dogfight both show it: neither can open the other's in VR.
 */
export const useWornKeys = create<WornKeys>()(() => ({
  isOpen: false,
  side: "right",
  press: null,
  note: "",
}));

export const shutWornKeys = (): void =>
  useWornKeys.setState(useWornKeys.getInitialState(), true);

/** Leads to it, from the page that says what the controllers do. */
export const WORN_KEYS: BoardKey & { id: string } = {
  id: `${KEY}open`,
  name: "Change",
  spoken: "Change what the buttons do",
};

const nameOf = (action: WornAction | null): string =>
  action === null ? "Nothing" : wornActions[action];

const idOf = ({ button, way }: WornPress): string => `${PRESS}${button}-${way}`;

/** What has become of what was on a press before. */
const describeChange = (
  press: WornPress,
  before: WornAction | null,
): string => {
  const { worn } = useControls.getState();
  const now = `${nameOfPress(press)}: ${nameOf(worn[press.button][press.way])}.`;

  if (before === null) return now;

  const [place] = pressesOf(worn, before);

  return place === undefined
    ? `${now} No button does this now: ${nameOf(before)}.`
    : `${now} ${nameOfPress(place)}: ${nameOf(before)}.`;
};

const put = (word: string): void => {
  const { press } = useWornKeys.getState();
  const action = wornActionIds.find((id) => id === word) ?? null;

  if (!press || (action === null && word !== NOTHING)) return;

  const before = useControls.getState().worn[press.button][press.way];

  useControls.getState().bindWorn(press, action);
  useWornKeys.setState({
    press: null,
    note: before === action ? "" : describeChange(press, before),
  });
};

const choose = (id: string): void => {
  const press = wornPresses.find((candidate) => idOf(candidate) === id);

  if (!press) return;

  const isGuns = useControls.getState().worn[press.button].tap === "fire";

  if (isGuns && press.way === "held") {
    useWornKeys.setState({ note: "This one fires for as long as it is held." });
  } else useWornKeys.setState({ press, note: "" });
};

/** @returns Whether the key was one of this page's */
export const pressWornKeys = (id: string): boolean => {
  if (!id.startsWith(KEY)) return false;

  const side = wornSides.find((name) => id === `${HAND}${name}`);

  if (id === WORN_KEYS.id) useWornKeys.setState({ isOpen: true });
  else if (id === SHUT) shutWornKeys();
  else if (id === CANCEL) useWornKeys.setState({ press: null });
  else if (id === RESET) {
    useControls.getState().resetWorn();
    useWornKeys.setState({ note: "All buttons are as at first." });
  } else if (side) useWornKeys.setState({ side, note: "" });
  else if (id.startsWith(PRESS)) choose(id);
  else if (id.startsWith(PUT)) put(id.slice(PUT.length));

  return true;
};

type WornPage = Pick<Board, "title" | "lines" | "groups" | "tabs" | "back">;

/** All that a press can be given. */
const readChoice = (press: WornPress): WornPage => {
  const { worn } = useControls.getState();
  const now = worn[press.button][press.way];
  const actions = [...wornActionIds, null];

  return {
    title: nameOfPress(press),
    back: { id: CANCEL, name: "Cancel" },
    lines:
      now === "fire" ? ["The gun changes places with what you choose."] : [],
    tabs: [],
    groups: [
      {
        columns: 5,
        keys: actions
          .filter((action) => canPut(worn, press, action))
          .map((action) => ({
            id: `${PUT}${action ?? NOTHING}`,
            name: nameOf(action),
            isOn: action === now,
          })),
      },
    ],
  };
};

/** The buttons of one hand: tapped above, and held below. */
const readHand = (side: WornSide, note: string): WornPage => {
  const { worn } = useControls.getState();
  const presses = wornPresses.filter(({ button }) => sideOf(button) === side);
  const keyOf = (press: WornPress): BoardKey => ({
    id: idOf(press),
    name: nameOnHand(press),
    value:
      press.way === "held" && worn[press.button].tap === "fire"
        ? "Goes on firing"
        : nameOf(worn[press.button][press.way]),
  });

  return {
    title: "Change a button",
    back: { id: SHUT, name: "Back" },
    lines: [
      note === ""
        ? `They work while this hand grips the ${side === "left" ? "throttle" : "stick"}. The thumbstick always does.`
        : note,
    ],
    tabs: [
      ...wornSides.map((name) => ({
        id: `${HAND}${name}`,
        name: HAND_NAMES[name],
        isOn: name === side,
      })),
      { id: RESET, name: "Reset all", spoken: "Reset all buttons" },
    ],
    groups: [
      {
        columns: 4,
        keys: [
          ...presses.filter(({ way }) => way === "tap"),
          ...presses.filter(({ way }) => way === "held"),
        ].map((press) => keyOf(press)),
      },
    ],
  };
};

/** The page as it is to be now, or null while it is shut. */
export const readWornKeys = (): WornPage | null => {
  const { isOpen, side, press, note } = useWornKeys.getState();

  if (!isOpen) return null;

  return press === null ? readHand(side, note) : readChoice(press);
};
