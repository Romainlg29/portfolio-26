import type { View } from "../net/messages";

/**
 * Whether nobody may fire yet, as the jets have not passed each other.
 * @hot
 */
export const isFireHeld = ({ isFireHeld, holdSeconds }: View): boolean =>
  isFireHeld ?? (holdSeconds ?? null) !== null;
