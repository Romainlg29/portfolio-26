const listeners = new Set<() => void>();

/** Presses the guarded button on the desk, as a click on it does. */
export const pressJetButton = (): void => {
  for (const listener of listeners) listener();
};

/** Calls back when the button is to be pressed from elsewhere. */
export const onJetButton = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};
