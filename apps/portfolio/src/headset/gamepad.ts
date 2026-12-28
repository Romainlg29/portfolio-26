import { shapeStick } from "@/dogfight/input/Controller";

/** The buttons of the browser's "xr-standard" layout. */
export const BUTTONS = {
  trigger: 0,
  grip: 1,
  stick: 3,
  lower: 4,
  upper: 5,
} as const;
/** A thumbstick is the second pair of axes: the first is a touchpad's. */
const AXES = { across: 2, down: 3 } as const;
const PRESSED = 0.5;

type Held = Pick<XRInputSource, "gamepad"> | null;

/** @hot */
export const isDown = (source: Held, button: number): boolean =>
  (source?.gamepad?.buttons[button]?.value ?? 0) > PRESSED;

/** How far the trigger is pulled, 0 to 1. @hot */
export const triggerOf = (source: Held): number =>
  source?.gamepad?.buttons[BUTTONS.trigger]?.value ?? 0;

/**
 * How far a thumb pushes its stick, -1 to 1: to the right, or back.
 * @hot
 */
export const thumbOf = (source: Held, axis: keyof typeof AXES): number =>
  shapeStick(source?.gamepad?.axes[AXES[axis]] ?? 0);

/** Has a controller be felt for a moment, if it can. */
export const pulse = (
  source: Held,
  strength: number,
  milliseconds: number,
): void => {
  const pad = source?.gamepad as
    | {
        hapticActuators?: readonly {
          pulse?: (value: number, time: number) => unknown;
        }[];
      }
    | undefined;

  pad?.hapticActuators?.[0]?.pulse?.(strength, milliseconds);
};
