import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef } from "react";
import {
  CONTROL_CHECK_SECONDS,
  checkControls,
  type Controls,
  NEUTRAL,
} from "./checkSequence";
import { flight, useJetSettings } from "./settings";

/** Runs the control check while it is on: once through, then hands off. */
export const ControlCheck: FC = () => {
  const isChecking = useJetSettings((state) => state.isCheckingControls);
  const stop = useJetSettings((state) => state.checkControls);
  const invalidate = useThree((state) => state.invalidate);
  const seconds = useRef(0);
  const controls = useRef<Controls>({ ...NEUTRAL });

  useEffect(() => {
    seconds.current = 0;
    invalidate();
  }, [isChecking, invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (!isChecking) return;

    seconds.current += deltaSeconds;

    if (seconds.current >= CONTROL_CHECK_SECONDS) {
      flight.set(NEUTRAL);
      stop(false);

      return;
    }

    checkControls(seconds.current, controls.current);
    flight.set(controls.current);
  });

  return null;
};
