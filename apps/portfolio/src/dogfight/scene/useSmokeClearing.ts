import { useEffect } from "react";
import { useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";

/** Takes smoke out of the air where another moment, or another fight, is shown. */
export const useSmokeClearing = (
  smoke: { clearSmoke: () => void },
  theatre: Theatre,
): void =>
  useEffect(() => {
    const clear = (): void => smoke.clearSmoke();
    const stops = [
      theatre.listen({ onCut: clear }),
      useDogfight.subscribe(({ stage }, before) => {
        if (stage === "fight" && before.stage !== "fight") clear();
      }),
    ];

    return () => {
      for (const stop of stops) stop();
    };
  }, [smoke, theatre]);
