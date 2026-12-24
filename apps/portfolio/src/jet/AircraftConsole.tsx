import { type FC, useMemo } from "react";
import { useConsolePage } from "@/consoles";
import { paintAircraft } from "./paintAircraft";
import { useJetState } from "./settings";
import { useBlueprint } from "./useBlueprint";

/** The jet's plan and its state, on a monitor. */
export const AircraftConsole: FC = () => {
  const blueprint = useBlueprint();
  const state = useJetState();

  useConsolePage(
    "aircraft",
    useMemo(() => paintAircraft(blueprint, state), [blueprint, state]),
  );

  return null;
};
