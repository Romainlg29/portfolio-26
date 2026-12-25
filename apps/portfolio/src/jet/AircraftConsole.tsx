import { type FC, useEffect, useMemo } from "react";
import { useConsolePage } from "@/consoles";
import { useRoute } from "@/router";
import { paintBench } from "./bench/paintBench";
import { useBench } from "./bench/useBench";
import { watchBench } from "./bench/watchBench";
import { useBlueprint } from "./useBlueprint";

/**
 * The test bench, on a monitor: the jet's plan, and what can be tried on it. It
 * is painted again when something on it changes, and not from the cockpit, out
 * of whose sight it is.
 */
export const AircraftConsole: FC = () => {
  const blueprint = useBlueprint();
  const isSeen = useRoute().station !== "cockpit";
  const screen = useConsolePage(
    "aircraft",
    useMemo(() => paintBench(blueprint), [blueprint]),
  );

  useEffect(() => {
    if (screen === null || !isSeen) return;

    screen.refresh();

    return watchBench(() => screen.refresh());
  }, [screen, isSeen]);

  useEffect(
    () =>
      useBench.subscribe(({ focused }, before) => {
        if (focused !== before.focused) screen?.focus(focused);
      }),
    [screen],
  );

  return null;
};
