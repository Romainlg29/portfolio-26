/** What the pilot's hands and feet do, each -1 to 1, and the air brake, 0 to 1. */
export type Controls = {
  roll: number;
  pitch: number;
  yaw: number;
  airbrake: number;
};

export type ControlName = keyof Controls;

export const NEUTRAL: Readonly<Controls> = {
  roll: 0,
  pitch: 0,
  yaw: 0,
  airbrake: 0,
};

const STEP_SECONDS = 2.4;
const ORDER: readonly ControlName[] = ["pitch", "roll", "yaw", "airbrake"];

export const CONTROL_CHECK_SECONDS = STEP_SECONDS * ORDER.length;

/**
 * The control check a pilot does before taxiing: each control to one stop, to
 * the other and back, one after the other.
 * @param seconds Since it began
 * @param controls Written in place
 * @hot
 */
export const checkControls = (seconds: number, controls: Controls): void => {
  const step = Math.floor(seconds / STEP_SECONDS);
  const phase = (seconds / STEP_SECONDS - step) * Math.PI;

  for (let i = 0; i < ORDER.length; i += 1) {
    const name = ORDER[i]!;
    const swing = name === "airbrake" ? Math.sin(phase) : Math.sin(phase * 2);

    controls[name] = i === step ? swing : 0;
  }
};
