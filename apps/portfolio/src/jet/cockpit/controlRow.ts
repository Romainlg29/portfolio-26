/** How a control is moved, and so what a press or a drag does to it. */
export type ControlKind =
  | "button"
  | "guard"
  | "toggle"
  | "knob"
  | "lever"
  | "stick"
  | "throttle"
  | "pedal"
  | "handle";

/** The keypad's keys, row by row as they stand. */
export const KEYPAD_KEYS = [
  "1",
  "2",
  "3",
  "BIT",
  "4",
  "5",
  "6",
  "MRK",
  "7",
  "8",
  "9",
  "CLR",
  "Dash",
  "0",
  "Point",
  "ENT",
] as const;
export type KeypadKey = (typeof KEYPAD_KEYS)[number];
export type KeypadId = `keypad-${KeypadKey}`;

/** What each control answers to. */
export type ControlId =
  | KeypadId
  | "menu"
  | "navigation"
  | "weapons"
  | "systems"
  | "brightness"
  | "panel-volume"
  | "gear"
  | "battery"
  | "external-power"
  | "first-engine"
  | "second-engine"
  | "first-generator"
  | "second-generator"
  | "anti-ice"
  | "flood-light"
  | "navigation-light"
  | "formation-light"
  | "strobe"
  | "engine-guard"
  | "engine-master"
  | "fuel-guard"
  | "fuel-dump"
  | "jettison-guard"
  | "jettison"
  | "auxiliary-power"
  | "engine-start"
  | "all-lights"
  | "console-light"
  | "ignition"
  | "engine-control"
  | "fuel-boost"
  | "throttle"
  | "air-brake"
  | "air-brake-switch"
  | "cursor"
  | "trim-roll"
  | "trim-yaw"
  | "autopilot"
  | "flight-controls"
  | "arm-guard"
  | "master-arm"
  | "chaff"
  | "flares"
  | "jammer"
  | "laser"
  | "first-volume"
  | "second-volume"
  | "stick"
  | "trigger"
  | "release"
  | "trim"
  | "oxygen"
  | "air-conditioning"
  | "radar"
  | "cabin-temperature"
  | "pressurization"
  | "defog"
  | "suit-vent"
  | "oxygen-flow"
  | "oxygen-mixture"
  | "oxygen-supply"
  | "oxygen-emergency"
  | "canopy"
  | "eject"
  | "left-pedal"
  | "right-pedal";

export type Control = {
  id: ControlId;
  /** Its node in the jet's models */
  node: string;
  label: string;
  kind: ControlKind;
  /** The switch under a guard, which cannot be reached while it is shut */
  guards?: ControlId;
  /** Out of the pilot's sight: only the keyboard finds it */
  isOutOfSight?: boolean;
  /** What a switch's two ends are called, on first, when not On and Off */
  ends?: readonly [string, string];
  /** What a knob at a share of its travel gives, when not a share */
  read?: (share: number) => string;
};

/** Controls that stand together on the jet: the Tab key stops once for each. */
export type ControlPanel = {
  id: string;
  name: string;
  controls: readonly Control[];
  /** How many stand in a row, when up and down are to go from row to row */
  columnCount?: number;
};

type Extras = Omit<Control, "id" | "node" | "label" | "kind">;

/** Makes the rows of one kind, whose nodes start alike. */
const rowsOf =
  (kind: ControlKind, prefix: string) =>
  (id: ControlId, node: string, label: string, extras?: Extras): Control => ({
    id,
    node: `CTRL_${prefix}${node}`,
    label,
    kind,
    ...extras,
  });

export const button = rowsOf("button", "Btn_");
/** What is pushed as a button is, and is not called one. */
export const hat = rowsOf("button", "");
export const toggle = rowsOf("toggle", "Toggle_");
export const knob = rowsOf("knob", "Knob_");
export const guard = rowsOf("guard", "Guard_");
export const lever = rowsOf("lever", "");
export const handle = rowsOf("handle", "Handle_");
export const pedal = rowsOf("pedal", "Pedal_");
export const stick = rowsOf("stick", "Stick_");
export const throttle = rowsOf("throttle", "Throttle_");
