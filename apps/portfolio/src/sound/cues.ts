import type { Vector3Tuple } from "three";

/** A short sound, made by something that moves, clicks or lights. */
export type CueName =
  | "key"
  | "mouse"
  | "tile"
  | "push"
  | "detent"
  | "switch"
  | "guard"
  | "button"
  | "relay"
  | "tone"
  | "caution"
  | "igniter"
  | "canopyLatch"
  | "canopyJettison"
  | "ejectionSeat";

export type Cue = {
  name: CueName;
  /** Where in the hangar, in metres; in the visitor's hands when left out */
  position?: Vector3Tuple;
};

const listeners = new Set<(cue: Cue) => void>();

/** Asks for a sound. Nothing is heard until the visitor allows it. */
export const playCue = (name: CueName, position?: Vector3Tuple): void => {
  for (const listener of listeners) listener({ name, position });
};

/** Hears each sound asked for. Returns how to stop. */
export const onCue = (listener: (cue: Cue) => void): (() => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};
