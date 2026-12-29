import type { ControlId } from "./controls";

/** Where a hand has a control, in the control's own unit. */
const held = new Map<ControlId, number>();
const listeners = new Set<() => void>();

const tell = (): void => {
  for (const listen of listeners) listen();
};

/** Has a control stand where a hand has it, whatever is set. @hot */
export const holdAt = (id: ControlId, value: number): void => {
  if (held.get(id) === value) return;

  held.set(id, value);
  tell();
};

/** Has it go where what is set puts it: a switch springs back, or stays. */
export const dropControl = (id: ControlId): void => {
  if (held.delete(id)) tell();
};

/** Where a hand has it, or null when none does. */
export const heldAt = (id: ControlId): number | null => held.get(id) ?? null;

/** @returns How to hear no more of it */
export const onHeld = (listen: () => void): (() => void) => {
  listeners.add(listen);

  return () => void listeners.delete(listen);
};
