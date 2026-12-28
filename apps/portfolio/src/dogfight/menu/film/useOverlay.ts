import { useEffect } from "react";
import type { FlightReplay, Overlay } from "../../replay/FlightReplay";

/** Has something be told of each frame, for as long as it is on the page. */
export const useOverlay = (
  film: FlightReplay,
  overlay: Overlay | null,
): void => {
  useEffect(() => {
    if (!overlay) return;

    film.overlays.add(overlay);

    return () => void film.overlays.delete(overlay);
  }, [film, overlay]);
};
