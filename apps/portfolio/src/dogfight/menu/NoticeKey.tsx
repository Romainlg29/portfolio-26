import { type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useNotices } from "../notices/useNotices";

/** Has the visitor told when somebody looks for a fight, or no more. */
export const NoticeKey: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const status = useNotices((state) => state.status);
  const turnOn = useCallback(() => void dogfight.notices.turnOn(), [dogfight]);
  const turnOff = useCallback(
    () => void dogfight.notices.turnOff(),
    [dogfight],
  );

  if (status === "unavailable") return null;

  if (status === "needsHomeScreen") {
    return (
      <p className="notices">
        To be told when somebody looks for a fight, put this page on your Home
        Screen: press Share, then Add to Home Screen. Open it from there and
        turn notifications on.
      </p>
    );
  }

  if (status === "blocked") {
    return (
      <p className="notices">
        Your browser blocks notifications from this site. Allow them in its
        settings to be told when somebody looks for a fight.
      </p>
    );
  }

  if (status === "on") {
    return (
      <p className="notices" role="status">
        You get a notification when somebody looks for a fight, once an hour at
        most.{" "}
        <button type="button" className="word" onClick={turnOff}>
          Turn off
        </button>
      </p>
    );
  }

  return (
    <p className="notices">
      <button
        type="button"
        className="word"
        disabled={status === "asking"}
        onClick={turnOn}
      >
        Notify me when somebody looks for a fight
      </button>
      {status === "failed" && (
        <span role="alert"> That did not work. Try again in a while.</span>
      )}
    </p>
  );
};
