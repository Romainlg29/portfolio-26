import type { Airframe } from "@aeronautic/controls";
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useJetSettings } from "../settings";
import { controlAt, controls } from "./controls";
import { poseOf } from "./controlPose";
import { heldAt, onHeld } from "./heldControls";
import { useCockpit } from "./useCockpit";

/** How fast each kind moves, in its own unit a second. */
const RATES = [
  { unit: "deg", isHandle: false, rate: 420 },
  { unit: "m", isHandle: false, rate: 0.035 },
  // As long as it is held before it fires
  { unit: "m", isHandle: true, rate: 0.1 },
] as const;

/** Has the cockpit's controls go where what is set puts them. */
export const useDrives = (rig: Airframe): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const moved = controls.filter(
      ({ kind }) => !["stick", "throttle", "pedal"].includes(kind),
    );
    const drives = RATES.map(({ unit, isHandle, rate }) =>
      rig.drive({
        parts: moved
          .filter(
            ({ kind, node }) =>
              rig.surface(node)?.unit === unit &&
              (kind === "handle") === isHandle,
          )
          .map(({ node }) => node),
        from: (_values, part) => {
          const control = controlAt(part.name)!;

          return heldAt(control.id) ?? poseOf(control, part);
        },
        rate,
      }),
    );
    const refresh = () => {
      for (const drive of drives) drive.refresh();
      invalidate();
    };
    const stops = [
      useCockpit.subscribe((state, before) => {
        const isMoved =
          state.switchedOn !== before.switchedOn ||
          state.pressed !== before.pressed ||
          state.knobs !== before.knobs;

        if (isMoved) refresh();
      }),
      useJetSettings.subscribe(refresh),
      onHeld(refresh),
    ];

    refresh();

    return () => {
      for (const stop of stops) stop();
      for (const drive of drives) drive.dispose();
    };
  }, [rig, invalidate]);
};
