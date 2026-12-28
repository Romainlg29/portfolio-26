import { useEffect } from "react";
import { useLook } from "@/camera";
import { useCockpit } from "./useCockpit";

/** Where all of the wide screen has room when it is near. */
const ROOMY_QUERY = "(min-width: 1000px) and (min-aspect-ratio: 4/3)";
/** Down at the wide screen, and closer: there is more to read than elsewhere. */
const READING = { yawRadians: 0, pitchRadians: -0.17, zoom: 1.55 } as const;

/** Has the pilot lean in to a page they have opened, and back after it. */
export const useReading = (): void => {
  const page = useCockpit((state) => state.page);
  const isReading = useCockpit((state) => state.isReading);

  useEffect(() => {
    if (!isReading || !matchMedia(ROOMY_QUERY).matches) return;

    const { turnTo, lookAhead } = useLook.getState();

    turnTo(READING);

    return lookAhead;
  }, [page, isReading]);
};
