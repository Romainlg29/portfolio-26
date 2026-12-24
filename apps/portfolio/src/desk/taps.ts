/** How long a tap holds a key down. */
export const TAP_MILLISECONDS = 90;

const listeners = new Set<(code: string) => void>();

/**
 * Sinks and lifts a key of the desk's keyboard without typing it: what a touch
 * on a console does, so the keyboard answers it as it would a hand.
 */
export const tapKey = (code: string): void => {
  for (const listener of listeners) listener(code);
};

/** Calls back when a key is tapped. */
export const onTap = (listener: (code: string) => void): (() => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};
