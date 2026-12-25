import { type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { Ended } from "../net/messages";

const TITLES: Readonly<Record<Ended["score"], string>> = {
  won: "You won",
  drawn: "A draw",
  lost: "You lost",
};

type Told = Readonly<Record<Ended["score"], string>>;

const ENDINGS: Readonly<Record<Ended["ending"], Told>> = {
  shotDown: {
    won: "The other jet is down.",
    drawn: "Both jets are down.",
    lost: "You were shot down.",
  },
  crashed: {
    won: "The other jet flew into the ground.",
    drawn: "Both jets flew into the ground.",
    lost: "You flew into the ground.",
  },
  collided: {
    won: "You ran into each other.",
    drawn: "You ran into each other.",
    lost: "You ran into each other.",
  },
  leftArena: {
    won: "The other jet left the fight's airspace.",
    drawn: "Both left the fight's airspace.",
    lost: "You left the fight's airspace.",
  },
  timeUp: {
    won: "Time is up, and your jet is in the better state.",
    drawn: "Time is up, and neither is worse off.",
    lost: "Time is up, and your jet is in the worse state.",
  },
  forfeited: {
    won: "The other pilot gave up.",
    drawn: "Nobody went on.",
    lost: "You gave up.",
  },
};

/** How a fight went, and what to do next. */
export const Debrief: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const result = useDogfight((state) => state.result);
  const wish = useDogfight((state) => state.lastWish);
  const mode = useDogfight((state) => state.mode);
  const isInvited = wish?.type === "join" || wish?.type === "host";
  const again = useCallback(() => {
    dogfight.returnToLobby();
    if (wish) dogfight.ask(wish);
  }, [dogfight, wish]);
  const isReplaying = useDogfight((state) => state.isReplaying);
  const leave = useCallback(() => dogfight.returnToLobby(), [dogfight]);

  if (!result) return null;

  const { score, ending, rating } = result;

  return (
    <main className="panel debrief" data-score={score}>
      <h1>{TITLES[score]}</h1>
      <p role="status">{ENDINGS[ending][score]}</p>
      {rating && (
        <p>
          Your rating went from {Math.round(rating.before)} to{" "}
          <strong>{Math.round(rating.after)}</strong>.
        </p>
      )}
      {wish?.type === "queue" && mode === "friendly" && (
        <p>
          Only a few fights a day count between the same two pilots, or on one
          network. This one was past that, so no rating changed.
        </p>
      )}
      <div className="keys">
        {!isInvited && (
          <button type="button" className="key main" onClick={again}>
            Fight again
          </button>
        )}
        <button type="button" className="key" onClick={leave}>
          Back
        </button>
      </div>
      {isReplaying && <p className="replay">The last seconds again</p>}
    </main>
  );
};
