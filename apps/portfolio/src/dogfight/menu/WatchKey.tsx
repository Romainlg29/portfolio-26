import { type FC, type ReactNode, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import type { ListedFlight } from "../flights/flight";
import { useFlightReplay } from "../replay/useFlightReplay";
import { watchFlight } from "../replay/watchFlight";

type WatchKeyProps = {
  dogfight: Dogfight;
  flight: ListedFlight;
  /** What it says to a screen reader, where its words are not enough */
  label?: string;
  children: ReactNode;
};

/** Whoever comes back from a flight goes on from the key that showed it. */
const comeBack = (key: HTMLButtonElement | null): void => {
  if (!key || useFlightReplay.getState().watched !== key.value) return;

  useFlightReplay.setState({ watched: null });
  if (document.activeElement === document.body) key.focus();
};

/** Shows a whole flight again. */
export const WatchKey: FC<WatchKeyProps> = ({
  dogfight,
  flight,
  label,
  children,
}) => {
  const isLoading = useFlightReplay(({ loading }) => loading === flight.key);
  const hasFailed = useFlightReplay(({ failed }) => failed === flight.key);
  const watch = useCallback(
    () => void watchFlight(dogfight, flight),
    [dogfight, flight],
  );

  return (
    <>
      <button
        ref={comeBack}
        type="button"
        className="key"
        value={flight.key}
        aria-label={label}
        aria-busy={isLoading}
        onClick={watch}
      >
        {isLoading ? "Loading" : children}
      </button>
      {hasFailed && (
        <p className="refusal" role="alert">
          This flight cannot be shown.
        </p>
      )}
    </>
  );
};
