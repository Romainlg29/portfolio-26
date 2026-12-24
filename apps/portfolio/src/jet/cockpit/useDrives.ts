import type { ControlRig } from "@aeronautic/controls";
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useJetSettings } from "../settings";
import { controlAt, controls } from "./controls";
import { poseOf } from "./controlPose";
import { useCockpit } from "./useCockpit";

/** How fast each kind moves, in its own unit a second. */
const RATES = [
  { unit: "deg", rate: 420 },
  { unit: "m", rate: 0.035 },
] as const;

/** Has the cockpit's controls go where what is set puts them. */
export const useDrives = (rig: ControlRig): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const nodes = controls
      .filter(({ kind }) => !["stick", "throttle", "pedal"].includes(kind))
      .map(({ node }) => node);
    const drives = RATES.map(({ unit, rate }) =>
      rig.drive({
        parts: nodes.filter((node) => rig.surface(node)?.unit === unit),
        from: (_values, part) => poseOf(controlAt(part.name)!, part),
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
    ];

    refresh();

    return () => {
      for (const stop of stops) stop();
      for (const drive of drives) drive.dispose();
    };
  }, [rig, invalidate]);
};
