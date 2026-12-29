import { useEffect, useRef } from "react";
import { canSound, useSound } from "@/sound/useSound";
import type { Dogfight } from "../combat/Dogfight";
import { passedAt } from "../boot/selfTest";
import { useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import { useEmbed } from "../embed/useEmbed";
import { isInVr } from "../vr/useVr";
import { CockpitSound } from "./CockpitSound";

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
  const sound = useRef<CockpitSound | null>(null);

  useEffect(() => {
    if (!canSound()) return;

    const listening = new AbortController();
    const { signal } = listening;
    let isStarted = false;
    let passed = 0;
    const start = async (): Promise<void> => {
      if (isStarted) return;

      isStarted = true;
      const made = await CockpitSound.create();

      if (signal.aborted) made.dispose();
      else sound.current = made;
    };
    const follow = (): void => {
      const { stage, isPaused, mode } = useDogfight.getState();
      const isStill = isPaused && mode === "training";

      const isHeard =
        useSound.getState().isOn &&
        stage === "fight" &&
        !isStill &&
        // There is no seat any more to hear it from
        !combat.isOut &&
        (isInVr() || document.visibilityState === "visible");
      const passedNow = boot.isTesting ? passedAt(boot.seconds) : 0;

      sound.current?.follow(combat, isHeard, boot.light.share);
      if (passedNow > passed && isHeard) sound.current?.passTest();
      passed = passedNow;
    };
    const timer = setInterval(follow, FOLLOW_MILLISECONDS);
    const stop = combat.onEvent((event) =>
      sound.current?.strike(event, combat),
    );

    const stopChimes = school.onChime((chime) => sound.current?.chime(chime));
    const stopBooms = theatre.listen({
      onBoom: (boom) => sound.current?.boom(boom, combat),
    });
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
      stop();
      stopChimes();
      stopBooms();
      stopShown();
      sound.current?.dispose();
      sound.current = null;
    };
  }, [combat, boot, school, theatre]);
};
