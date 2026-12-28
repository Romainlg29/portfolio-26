import type { Wish } from "../combat/useDogfight";
import type { Refusal } from "../net/messages";

export const REFUSALS: Readonly<Record<Refusal, string>> = {
  unclear: "This page is out of date. Reload it.",
  badLoadout: "What hangs on the jet does not fit. Change it in the hangar.",
  alreadyFighting: "You are in a fight already.",
  noSuchCode: "No one is waiting under that code.",
  roomFull: "That room is full.",
  tooMany: "Too many tries. Wait a minute.",
  takenOver: "You have come in from another page. Reload this one to fly here.",
  unavailable: "The server has trouble. Try again in a while.",
};

/** Of a fight that was to be watched, the same reasons say something else. */
const WATCH_REFUSALS: Partial<Readonly<Record<Refusal, string>>> = {
  noSuchCode: "That fight is over.",
  roomFull: "Too many people watch that fight already.",
};

export const describeRefusal = (refusal: Refusal, wish: Wish | null): string =>
  (wish?.type === "watch" ? WATCH_REFUSALS[refusal] : undefined) ??
  REFUSALS[refusal];

/** Nobody has come by then, and a bot is offered. */
export const LONG_WAIT_SECONDS = 20;
