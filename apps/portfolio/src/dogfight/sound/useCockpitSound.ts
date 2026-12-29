import { useEffect, useRef } from "react";
import { canSound } from "@/sound/useSound";
import type { Dogfight } from "../combat/Dogfight";
import { useEmbed } from "../embed/useEmbed";
import type { Theatre } from "../replay/Theatre";
import { FlightSound } from "./FlightSound";

/** As often as the ear can tell. */
const FOLLOW_MILLISECONDS = 33;

/**
 * Makes the fight heard, from the visitor's first press on: browsers allow
 * none before. It has a clock of its own, for a slow picture not to slow it.
 * In the hangar's frame the press was in the hangar: it starts as it is shown.
 */
export const useCockpitSound = (
  { combat, boot, school }: Dogfight,
  theatre: Theatre,
): void => {
  const sound = useRef<FlightSound | null>(null);

  useEffect(() => {
    if (!canSound()) return;

    const listening = new AbortController();
    const { signal } = listening;
    let isStarted = false;
    const start = async (): Promise<void> => {
      if (isStarted) return;

      isStarted = true;
      const made = await FlightSound.create({
        combat,
        boot,
        school,
        theatre,
      });

      if (signal.aborted) made.dispose();
      else sound.current = made;
    };
    const timer = setInterval(
      () => sound.current?.follow(),
      FOLLOW_MILLISECONDS,
    );
    const startIfAllowed = (): void => {
      const isShown = useEmbed.getState().view === "flight";

      if (isShown && navigator.userActivation?.hasBeenActive) void start();
    };
    const stopShown = useEmbed.subscribe(startIfAllowed);

    addEventListener("click", () => void start(), { once: true, signal });
    startIfAllowed();

    return () => {
      listening.abort();
      clearInterval(timer);
      stopShown();
      sound.current?.dispose();
      sound.current = null;
    };
  }, [combat, boot, school, theatre]);
};
