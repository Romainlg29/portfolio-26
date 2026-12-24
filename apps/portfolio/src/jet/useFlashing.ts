import type { LightsHandle } from "@aeronautic/lights/react";
import { default_anticollision } from "@aeronautic/lights";
import { perceived_duration } from "@aeronautic/lights/physics";
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { isCalm } from "@/scene/isCalm";

const { pulse, flashesPerMinute } = default_anticollision();
const LIT_MILLISECONDS = perceived_duration(pulse) * 1000;
const DARK_MILLISECONDS = 60_000 / flashesPerMinute - LIT_MILLISECONDS;

/**
 * Flashes the beacons. To the eye one is lit or it is not, so a flash is two
 * frames, one for each: aeronautic's own clock would ask for all those between.
 * With less motion asked for they are lit, and do not flash.
 */
export const useFlashing = (
  lights: LightsHandle | null,
  isOn: boolean,
): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (!lights || !isOn) return;

    let isLit = false;
    let timer = 0;

    const beat = (): void => {
      isLit = isCalm() || !isLit;
      lights.updateSwitches({ anticollision: isLit });
      invalidate();
      if (isCalm()) return;

      timer = window.setTimeout(
        beat,
        isLit ? LIT_MILLISECONDS : DARK_MILLISECONDS,
      );
    };

    // Its clock stopped at the first instant of a flash, a beacon is lit
    // whenever it is switched on
    lights.timeScale = 0;
    beat();

    return () => {
      clearTimeout(timer);
      lights.updateSwitches({ anticollision: false });
      invalidate();
    };
  }, [lights, isOn, invalidate]);
};
