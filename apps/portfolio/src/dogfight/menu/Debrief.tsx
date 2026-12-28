import { type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { isPlayground, useDogfight } from "../combat/useDogfight";
import type { Ended } from "../net/messages";
import { useJustFlown } from "./useJustFlown";
import { WatchKey } from "./WatchKey";
import { describeDowned, ENDINGS, PLAYGROUND_TITLE, TITLES } from "./endings";

/** How it ended, and in the playground how many targets it brought down. */
const Outcome: FC<{ result: Ended; dogfight: Dogfight }> = ({
  result: { score, ending },
  dogfight,
}) => {
  const isAlone = useDogfight(isPlayground);
  const { downed } = dogfight.combat;

  return (
    <>
      <p role="status">
        {isAlone && ending === "forfeited"
          ? "You stopped flying."
          : ENDINGS[ending][score]}
      </p>
      {isAlone && downed > 0 && <p>{describeDowned(downed)}</p>}
    </>
  );
};

/** How a fight went, and what to do next. */
export const Debrief: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const result = useDogfight((state) => state.result);
  const wish = useDogfight((state) => state.lastWish);
  const mode = useDogfight((state) => state.mode);
  const isAlone = useDogfight(isPlayground);
  const isInvited = wish?.type === "join" || wish?.type === "host";
  const again = useCallback(() => {
    dogfight.returnToLobby();
    if (wish) dogfight.ask(wish);
  }, [dogfight, wish]);
  const isReplaying = useDogfight((state) => state.isReplaying);
  const leave = useCallback(() => dogfight.returnToLobby(), [dogfight]);
  const flown = useJustFlown(dogfight);

  if (!result) return null;

  const { score, rating } = result;

  return (
    <main className="panel debrief" data-score={score}>
      <h1>{isAlone ? PLAYGROUND_TITLE : TITLES[score]}</h1>
      <Outcome result={result} dogfight={dogfight} />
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
            {isAlone ? "Fly again" : "Fight again"}
          </button>
        )}
        <button type="button" className="key" onClick={leave}>
          Back
        </button>
        {flown && (
          <WatchKey dogfight={dogfight} flight={flown}>
            Watch the whole flight
          </WatchKey>
        )}
      </div>
      {isReplaying && <p className="replay">The last seconds again</p>}
    </main>
  );
};
