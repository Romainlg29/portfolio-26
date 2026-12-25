import { useEngines } from "@/jet/engines";

/** What the red button does next: it says so before it is pressed. */
export const useButtonName = (): string =>
  useEngines(({ phase }) =>
    phase === "off" || phase === "stopping"
      ? "Start the engines"
      : "Stop the engines",
  );
