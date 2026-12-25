import { type ChangeEvent, type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import type { Frequency } from "../net/messages";
import { useNotices } from "../notices/useNotices";

const FREQUENCIES: readonly { frequency: Frequency; name: string }[] = [
  { frequency: "eachTime", name: "Every time" },
  { frequency: "hourly", name: "Once an hour at most" },
  { frequency: "daily", name: "Once a day at most" },
];

/** How often the visitor is told. */
const FrequencyChoice: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const chosen = useNotices((state) => state.frequency);
  const choose = useCallback(
    ({ currentTarget }: ChangeEvent<HTMLSelectElement>) =>
      void dogfight.notices.choose(currentTarget.value as Frequency),
    [dogfight],
  );

  return (
    <select aria-label="How often" value={chosen} onChange={choose}>
      {FREQUENCIES.map(({ frequency, name }) => (
        <option key={frequency} value={frequency}>
          {name}
        </option>
      ))}
    </select>
  );
};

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
      <div className="notices">
        <p role="status">
          You get a notification when somebody looks for a fight.
        </p>
        <div className="keys">
          <FrequencyChoice dogfight={dogfight} />
          <button type="button" className="key" onClick={turnOff}>
            Turn off
          </button>
        </div>
      </div>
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
