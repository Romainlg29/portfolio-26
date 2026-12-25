import type { FC } from "react";
import { useEngines } from "@/jet/engines";
import { useRoute } from "@/router";
import { flyOut } from "./useDeparture";

/** The way to the dogfight: at the doors, and in the seat of a jet that runs. */
export const FlyOutKey: FC = () => {
  const { station } = useRoute();
  const areRunning = useEngines(
    ({ phases }) => phases.left === "running" && phases.right === "running",
  );
  const isOffered =
    station === "doors" || (station === "cockpit" && areRunning);

  return isOffered ? (
    <button type="button" className="corner-key" onClick={flyOut}>
      Fly out
    </button>
  ) : null;
};
