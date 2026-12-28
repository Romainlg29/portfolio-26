import { placeOf, seatOf } from "../combat/seats";
import { type FightEvent, type Side, SIDES } from "../net/messages";

/**
 * Tells an event as if the visitor had flown on another side. What listens to
 * a fight knows the side of the last one only, and a flight that is shown again
 * can have been flown on the other. Each jet stays in its seat.
 */
export const seenFrom = (
  event: FightEvent,
  flown: Side,
  known: Side,
): FightEvent => {
  if (flown === known) return event;

  const turned = (side: Side): Side =>
    SIDES[placeOf(seatOf(side, flown), known)]!;

  if (event.type === "hit") return { ...event, on: turned(event.on) };
  if (event.type === "downed") {
    return {
      ...event,
      side: turned(event.side),
      by: event.by && turned(event.by),
    };
  }
  if ("by" in event) return { ...event, by: turned(event.by) };

  return event;
};
