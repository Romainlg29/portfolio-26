import { create } from "zustand";
import {
  canPut,
  canShare,
  canSwap,
  type Deeds,
  hasGun,
  nameOfPress,
  nameOnHand,
  othersOn,
  pressesOf,
  sideOf,
  type WornAction,
  wornActionIds,
  wornActions,
  type WornBindings,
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
const OFF = `${KEY}off`;
const SHARE = `${KEY}share`;
const SWAP = `${KEY}swap`;
const KIND = `${KEY}kind-`;
const ACTION = `${KEY}action-`;
const HAND = `${KEY}hand-`;
const PRESS = `${KEY}press-`;

const HAND_NAMES: Readonly<Record<WornSide, string>> = {
  left: "Left hand",
  right: "Right hand",
};

const KIND_NAMES = {
  fighting: "Fighting",
  flying: "Flying and view",
} as const;

type Kind = keyof typeof KIND_NAMES;

const kinds = Object.keys(KIND_NAMES) as Kind[];

const FIGHTING: ReadonlySet<WornAction> = new Set([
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
]);

type WornKeys = {
  isOpen: boolean;
  /** Which actions are shown */
  kind: Kind;
  /** What is to be put on a button, or null while that is chosen */
  action: WornAction | null;
  /** Whose buttons are shown, for it to be put on */
  side: WornSide;
  /** One that does something else already: it is asked what becomes of that */
  taken: WornPress | null;
  /** What the last change did */
  note: string;
};

/**
 * The page that changes what the buttons of a headset's controllers do: an action
 * is chosen, and then its button is pressed, as with the keys of a keyboard. The
 * hangar and the dogfight both show it: neither can open the other's in VR.
 */
export const useWornKeys = create<WornKeys>()(() => ({
  isOpen: false,
  kind: "fighting",
  action: null,
  side: "right",
  taken: null,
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

const readWorn = (): WornBindings => useControls.getState().worn;

const namesOf = (deeds: Deeds): string =>
  deeds.map((action) => wornActions[action]).join(" + ") || "Nothing";

const idOf = ({ button, way }: WornPress): string => `${PRESS}${button}-${way}`;

/**
 * Whether the next button that is pressed is the answer to this page, and is to do
 * nothing else.
 * @hot
 */
export const isWornPressAsked = (): boolean => {
  const { isOpen, action, taken } = useWornKeys.getState();

  return isOpen && action !== null && taken === null;
};

/** Goes back to the actions, and says what came of it. */
const finish = (note: string): void =>
  useWornKeys.setState({ action: null, taken: null, note });

const placesOf = (worn: WornBindings, action: WornAction): string =>
  pressesOf(worn, action)
    .map((press) => nameOfPress(press))
    .join(" / ");

/** What a press does now, and what else has another button than before. */
const describeChange = (press: WornPress, before: WornBindings): string => {
  const worn = readWorn();
  const deeds = worn[press.button][press.way];
  const now = `${nameOfPress(press)}: ${namesOf(deeds)}.`;
  const moved = wornActionIds
    .filter((id) => !deeds.includes(id))
    .filter((id) => placesOf(worn, id) !== placesOf(before, id))
    .map((id) => {
      const places = placesOf(worn, id);

      return places === ""
        ? `No button does this now: ${wornActions[id]}.`
        : `${places}: ${wornActions[id]}.`;
    });

  return [now, ...moved].join(" ");
};

const put = (press: WornPress, way: "share" | "swap"): void => {
  const { action } = useWornKeys.getState();
  const before = readWorn();

  if (action === null) return;
  if (way === "share") useControls.getState().shareWorn(press, action);
  else useControls.getState().swapWorn(press, action);
  finish(describeChange(press, before));
};

/** Why an action cannot be put on a press, or null if it can. */
const refuse = (press: WornPress, action: WornAction): string | null => {
  const worn = readWorn();

  if (canShare(worn, press, action) || canSwap(worn, press, action)) {
    return null;
  }
  if (canPut(worn, press, action)) {
    return `${nameOfPress(press)} does two things already, and the gun has to stay.`;
  }

  return action === "fire"
    ? "The gun fires for as long as its button is held: tap one instead."
    : `${nameOfPress({ ...press, way: "tap" })} fires the gun for as long as it is held.`;
};

/** Puts the action on a button, or asks first where that has something to do. */
export const hearWornPress = (press: WornPress): void => {
  const { action } = useWornKeys.getState();

  if (action === null) return;

  const deeds = readWorn()[press.button][press.way];
  const refusal = refuse(press, action);

  if (deeds.includes(action)) finish("");
  else if (refusal !== null) {
    useWornKeys.setState({ side: sideOf(press.button), note: refusal });
  } else if (deeds.length === 0) put(press, "share");
  else useWornKeys.setState({ taken: press, note: "" });
};

const chooseAction = (word: string): void => {
  const action = wornActionIds.find((id) => id === word);

  if (!action) return;

  const [press] = pressesOf(readWorn(), action);

  useWornKeys.setState({
    action,
    side: press ? sideOf(press.button) : "right",
    note: "",
  });
};

const takeOff = (): void => {
  const { action } = useWornKeys.getState();

  if (action === null) return;

  useControls.getState().takeOffWorn(action);
  finish(`No button does this now: ${wornActions[action]}.`);
};

/** One step back: from what becomes of a button to the buttons, and to the actions. */
const cancel = (): void => {
  const { taken } = useWornKeys.getState();

  if (taken) useWornKeys.setState({ taken: null });
  else finish("");
};

const putOnTaken = (way: "share" | "swap"): void => {
  const { taken } = useWornKeys.getState();

  if (taken) put(taken, way);
};

const reset = (): void => {
  useControls.getState().resetWorn();
  finish("All buttons are as at first.");
};

const DEEDS: Readonly<Record<string, () => void>> = {
  [WORN_KEYS.id]: () => useWornKeys.setState({ isOpen: true }),
  [SHUT]: shutWornKeys,
  [CANCEL]: cancel,
  [RESET]: reset,
  [OFF]: takeOff,
  [SHARE]: () => putOnTaken("share"),
  [SWAP]: () => putOnTaken("swap"),
};

/** @returns Whether the key was one of this page's */
export const pressWornKeys = (id: string): boolean => {
  if (!id.startsWith(KEY)) return false;

  const kind = kinds.find((name) => id === `${KIND}${name}`);
  const side = wornSides.find((name) => id === `${HAND}${name}`);
  const press = wornPresses.find((candidate) => idOf(candidate) === id);

  if (kind) useWornKeys.setState({ kind, note: "" });
  else if (side) useWornKeys.setState({ side, note: "" });
  else if (press) hearWornPress(press);
  else if (id.startsWith(ACTION)) chooseAction(id.slice(ACTION.length));
  else DEEDS[id]?.();

  return true;
};

type WornPage = Pick<Board, "title" | "lines" | "groups" | "tabs" | "back">;

/** All that the buttons can do, each with the one that does it. */
const readActions = ({ kind, note }: WornKeys): WornPage => {
  const worn = readWorn();

  return {
    title: "Change the buttons",
    back: { id: SHUT, name: "Back" },
    lines: [note === "" ? "Choose what to do, then press its button." : note],
    tabs: [
      ...kinds.map((name) => ({
        id: `${KIND}${name}`,
        name: KIND_NAMES[name],
        isOn: name === kind,
      })),
      { id: RESET, name: "Reset all", spoken: "Reset all buttons" },
    ],
    groups: [
      {
        columns: 4,
        keys: wornActionIds
          .filter((action) => FIGHTING.has(action) === (kind === "fighting"))
          .map((action) => ({
            id: `${ACTION}${action}`,
            name: wornActions[action],
            value: placesOf(worn, action) || "None",
          })),
      },
    ],
  };
};

/** The buttons of one hand, tapped above and held below: one is waited for. */
const readButtons = (
  { side, note }: WornKeys,
  action: WornAction,
): WornPage => {
  const worn = readWorn();
  const presses = wornPresses.filter(({ button }) => sideOf(button) === side);
  const keyOf = (press: WornPress): BoardKey => ({
    id: idOf(press),
    name: nameOnHand(press),
    value:
      press.way === "held" && hasGun(worn, press.button)
        ? "Goes on firing"
        : namesOf(worn[press.button][press.way]),
    isOn: worn[press.button][press.way].includes(action),
  });

  return {
    title: wornActions[action],
    back: { id: CANCEL, name: "Cancel" },
    lines: [
      note === ""
        ? "Press or hold its button on a controller. Choose a trigger here."
        : note,
    ],
    tabs: [
      ...wornSides.map((name) => ({
        id: `${HAND}${name}`,
        name: HAND_NAMES[name],
        isOn: name === side,
      })),
      ...(action === "fire" || pressesOf(worn, action).length === 0
        ? []
        : [{ id: OFF, name: "No button", spoken: "Take it off its button" }]),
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

/** What is to become of what a button does already. */
const readTaken = (press: WornPress, action: WornAction): WornPage => {
  const worn = readWorn();
  const others = othersOn(worn, press, action);
  const [from] = pressesOf(worn, action);

  return {
    title: wornActions[action],
    back: { id: CANCEL, name: "Cancel" },
    lines: [`${nameOfPress(press)} already does this: ${namesOf(others)}.`],
    tabs: [],
    groups: [
      {
        columns: 2,
        keys: [
          ...(canShare(worn, press, action)
            ? [
                {
                  id: SHARE,
                  name: "Do both",
                  value: namesOf([...others, action]),
                },
              ]
            : []),
          ...(canSwap(worn, press, action)
            ? [
                {
                  id: SWAP,
                  name: from ? "Swap them" : "Replace it",
                  value: from
                    ? `${namesOf(others)} to ${nameOfPress(from)}`
                    : `Only ${wornActions[action]}`,
                },
              ]
            : []),
        ],
      },
    ],
  };
};

/** The page as it is to be now, or null while it is shut. */
export const readWornKeys = (): WornPage | null => {
  const state = useWornKeys.getState();
  const { isOpen, action, taken } = state;

  if (!isOpen) return null;
  if (action === null) return readActions(state);

  return taken ? readTaken(taken, action) : readButtons(state, action);
};
