import { isOnWheels } from "../sensors";
import { useJetSettings } from "../settings";
import type { Control, ControlKind } from "./controls";
import { heldState } from "./heldSwitches";
import { useCockpit } from "./useCockpit";

const KNOB_TRAVEL_DEGREES = 300;
const SWITCH_ANGLE_DEGREES = 25;
const GEAR_NUDGE_DEGREES = 9;

export type Limits = { min: number; max: number };

const isCanopyOpen = (): boolean => useJetSettings.getState().isCanopyOpen;
/** On the ground its lever is locked down, whatever a hand does. */
const isGearDown = (): boolean =>
  isOnWheels() || useCockpit.getState().switchedOn.has("gear");
const isUpOrOn = ({ id }: Control): boolean =>
  useCockpit.getState().switchedOn.has(id);
const isDown = ({ id }: Control): boolean =>
  useCockpit.getState().pressed.has(id);
const knobShare = ({ id }: Control): number =>
  useCockpit.getState().knobs[id] ?? 0.5;

const POSES: Readonly<
  Partial<Record<ControlKind, (control: Control, limits: Limits) => number>>
> = {
  button: (control, { min, max }) => (isDown(control) ? max : min),
  handle: (control, { min, max }) => (isDown(control) ? max : min),
  guard: (control, { min, max }) => (isUpOrOn(control) ? max : min),
  // Aft is positive, and off
  toggle: (control) =>
    isUpOrOn(control) ? -SWITCH_ANGLE_DEGREES : SWITCH_ANGLE_DEGREES,
  knob: (control) => (0.5 - knobShare(control)) * KNOB_TRAVEL_DEGREES,
  lever: (control, { min, max }) => {
    if (control.id === "gear") {
      const nudge = isDown(control) ? GEAR_NUDGE_DEGREES : 0;

      return isGearDown() ? min + nudge : max - nudge;
    }

    return isCanopyOpen() ? max : min;
  },
};

/** The share of its travel that a knob has at an angle. */
export const knobShareAt = (degrees: number): number =>
  0.5 - degrees / KNOB_TRAVEL_DEGREES;

/**
 * Where a control should stand for what is set, in its own unit. The stick,
 * the throttle and the pedals are the flight's: null.
 */
export const poseOf = (control: Control, limits: Limits): number | null =>
  POSES[control.kind]?.(control, limits) ?? null;

const LIMITER_ENDS = ["Limiter off", "Limiter on"] as const;

const WORDS: Readonly<Record<ControlKind, (control: Control) => string>> = {
  button: (control) => (isUpOrOn(control) ? "On" : ""),
  guard: (control) => (isUpOrOn(control) ? "Up" : "Shut"),
  toggle: (control) => {
    // The same switch tests the controls in the hangar
    const ends =
      control.id === "flight-controls" && !isOnWheels()
        ? LIMITER_ENDS
        : control.ends;
    const [on, off] = ends ?? ["On", "Off"];

    return isUpOrOn(control) ? on : off;
  },
  knob: (control) => {
    const share = knobShare(control);

    return control.read?.(share) ?? `${Math.round(share * 100)} %`;
  },
  lever: ({ id }) => {
    if (id === "gear") return isGearDown() ? "Down" : "Up";

    return isCanopyOpen() ? "Open" : "Shut";
  },
  stick: () => "Drag it",
  throttle: () => "Drag it",
  pedal: () => "",
  handle: () => "Pull it up",
};

/** The first letter as a sentence has it: a label starts with it. */
const capitalize = (words: string): string =>
  `${words.at(0)!.toUpperCase()}${words.slice(1)}`;

/** How a control stands, in a few words, for its label. */
export const describeControl = (control: Control): string => {
  const held = heldState(control.id);

  return held === null
    ? WORDS[control.kind](control)
    : `${capitalize(held)}: weight on wheels`;
};

/** What a control is called, and how it stands. */
export const nameControl = (control: Control): string => {
  const state = describeControl(control);

  return state ? `${control.label}: ${state}` : control.label;
};
