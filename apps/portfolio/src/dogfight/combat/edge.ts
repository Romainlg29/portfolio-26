import type { View } from "../net/messages";

/** How long a jet may stay out of the fight's place before it is lost. */
const MOST_SECONDS_OUTSIDE = 30;

/** The whole seconds left to turn back, or null for a jet that is inside. */
export const secondsToTurnBack = ({ you }: View): number | null =>
  you.secondsOutside > 0
    ? Math.ceil(Math.max(MOST_SECONDS_OUTSIDE - you.secondsOutside, 0))
    : null;
