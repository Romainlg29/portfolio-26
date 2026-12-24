import { type FC, useMemo } from "react";
import { useConsolePage } from "@/consoles";
import { paintAircraft } from "./paintAircraft";
import { useJetState } from "./settings";
import { useBlueprint } from "./useBlueprint";

/** The jet's plan and its state, on a monitor. */
export const AircraftConsole: FC = () => {
  const blueprint = useBlueprint();
  const { isCanopyOpen, isBayOpen, assignment, arePylonsFitted } =
    useJetState();

  useConsolePage(
    "aircraft",
    useMemo(
      () =>
        paintAircraft(blueprint, {
          isCanopyOpen,
          isBayOpen,
          assignment,
          arePylonsFitted,
        }),
      [blueprint, isCanopyOpen, isBayOpen, assignment, arePylonsFitted],
    ),
  );

  return null;
};
