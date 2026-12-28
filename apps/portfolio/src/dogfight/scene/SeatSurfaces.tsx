import {
  type ControlSurface,
  defaultControlMixing,
  mixSurface,
  type SurfaceKind,
} from "@aeronautic/controls";
import { AirframeDrive, useAirframe } from "@aeronautic/controls/react";
import type { FlightValues } from "@aeronautic/core";
import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, useCallback } from "react";
import type { OwnJet } from "../flight/OwnJet";
import { createFlight, writeSurfaces } from "./airspeed";
import { AT_ONCE } from "./frames";

const KINDS: SurfaceKind[] = [
  "elevon",
  "leadingEdgeFlap",
  "dragRudder",
  "airbrake",
];
const MIXING = defaultControlMixing();

/**
 * Has the wings that the pilot looks back at move as the flight computer has
 * them. The stick is in the flight round it, so these go by one of their own.
 */
export const SeatSurfaces: FC<{ own: OwnJet }> = ({ own }) => {
  const rig = useAirframe();
  const moved = useInstance(() => createFlight(), []);
  const mix = useCallback(
    (_stick: Readonly<FlightValues>, part: ControlSurface) =>
      mixSurface(part, moved.values, MIXING),
    [moved],
  );

  useFrame(() => {
    const { version } = moved;

    writeSurfaces(moved, own);
    // The rig looks again by itself only when the stick has moved
    if (moved.version !== version) rig.refresh();
  }, AT_ONCE);

  return <AirframeDrive kinds={KINDS} from={mix} />;
};
