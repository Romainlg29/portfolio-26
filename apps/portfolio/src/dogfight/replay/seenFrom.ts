import type { FightEvent, Side } from "../net/messages";

/** The other jet of a fight between two, where a visitor flies on that side. */
const otherOf = (side: Side): Side => (side === "one" ? "two" : "one");

/**
 * Tells an event as if the visitor had flown on another side. What listens to
 * a fight knows the side of the last one only, and a flight that is shown again
 * can have been flown on the other.
 */
export const seenFrom = (
  event: FightEvent,
  flown: Side,
  known: Side,
): FightEvent => {
  if (flown === known) return event;

  const turned = (side: Side): Side =>
    side === flown ? known : otherOf(known);

  if (event.type === "hit") return { ...event, on: turned(event.on) };
  // Only among many, whose sides nobody trades
  if (event.type === "downed") return event;
  if ("by" in event) return { ...event, by: turned(event.by) };

  return event;
};
