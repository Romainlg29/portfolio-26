import type { Ended, Side } from "../net/messages";

/** How a fight went for one side of it. */
export const scoreOf = (winner: Side | null, side: Side): Ended["score"] => {
  if (winner === null) return "drawn";

  return winner === side ? "won" : "lost";
};
