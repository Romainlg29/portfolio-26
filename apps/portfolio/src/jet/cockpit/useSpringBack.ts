import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { flight } from "../settings";
import { flyingSeat } from "./seat";
import { trimOf } from "./trim";
import { useCockpit } from "./useCockpit";

/** Of what is left, how much the springs take a second. */
const STIFFNESS = 14;
const REST = 0.004;

const pose = { roll: 0, pitch: 0, yaw: 0 };
/** There is nothing left to bring back. */
const HELD = { isLetGo: false } as const;

/** Brings the stick and the pedals back to their neutral once they are let go. */
export const useSpringBack = (): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(
    () =>
      useCockpit.subscribe(({ isLetGo }) => {
        if (isLetGo) invalidate();
      }),
    [invalidate],
  );

  useFrame((_state, deltaSeconds) => {
    if (flyingSeat() || !useCockpit.getState().isLetGo) return;

    const { knobs } = useCockpit.getState();
    const neutralRoll = trimOf(knobs["trim-roll"]);
    const neutralYaw = trimOf(knobs["trim-yaw"]);
    const roll = flight.values.roll - neutralRoll;
    const yaw = flight.values.yaw - neutralYaw;
    const { pitch } = flight.values;
    const left = Math.exp(-STIFFNESS * deltaSeconds);
    const isBack = Math.abs(roll) + Math.abs(pitch) + Math.abs(yaw) < REST;
    const share = isBack ? 0 : left;

    pose.roll = neutralRoll + roll * share;
    pose.pitch = pitch * share;
    pose.yaw = neutralYaw + yaw * share;
    flight.set(pose);
    if (isBack) useCockpit.setState(HELD);
  });
};
