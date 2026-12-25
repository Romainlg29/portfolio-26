import type { Pulse } from "@aeronautic/lights/physics";
import { perceivedDuration } from "@aeronautic/lights/physics";
import { useEffect, useState } from "react";
import { isCalm } from "@/scene/isCalm";

/** A beacon's flash, as aeronautic has a flash tube's. */
export const FLASH = {
  pulse: { shape: "exponential", durationSeconds: 2e-4 } satisfies Pulse,
  flashesPerMinute: 60,
};

const LIT_MILLISECONDS = perceivedDuration(FLASH.pulse) * 1000;
const DARK_MILLISECONDS = 60_000 / FLASH.flashesPerMinute - LIT_MILLISECONDS;

/**
 * Flashes the beacons. To the eye one is lit or it is not, so a flash is two
 * frames, one for each: aeronautic's own clock would ask for all those between.
 * With less motion asked for they are lit, and do not flash.
 * @returns Whether they are lit now
 */
export const useFlashing = (isOn: boolean): boolean => {
  const [isLit, setIsLit] = useState(false);

  useEffect(() => {
    if (!isOn) return;

    let timer = 0;

    const flash = (isNowLit: boolean): void => {
      setIsLit(isNowLit);
      if (isCalm()) return;

      timer = window.setTimeout(
        () => flash(!isNowLit),
        isNowLit ? LIT_MILLISECONDS : DARK_MILLISECONDS,
      );
    };

    flash(true);

    return () => {
      clearTimeout(timer);
      setIsLit(false);
    };
  }, [isOn]);

  return isLit;
};
