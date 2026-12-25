import { useFrame } from "@react-three/fiber";
import { type FC, useMemo } from "react";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { during } from "./curves";
import { ejection } from "./ejection";
import { ROCKET_SECONDS } from "./ejectionCurves";
import { createFloorDust, createRocketSmoke } from "./Puffs";

/** The throttle from which dust leaves the floor, and at which most does. */
const LIFTS_THROTTLE = 0.6;
const MOST_THROTTLE = 1.1;
const SMOKE_BUILDS_SECONDS = 0.3;

type BlastsProps = {
  /** What the engines do now, 0 to 1.1: read in each frame */
  readThrottle: () => number;
};

/** The dust behind the engines, and the smoke under a seat that has gone. */
export const Blasts: FC<BlastsProps> = ({ readThrottle }) => {
  const dust = useInstance(createFloorDust, []);
  const smoke = useInstance(createRocketSmoke, []);
  const isStill = useMemo(isCalm, []);

  useFrame(({ clock }) => {
    if (isStill) return;

    const fired = ejection.isOn ? ejection.seconds - ROCKET_SECONDS : 0;

    dust.blow(
      during(readThrottle(), LIFTS_THROTTLE, MOST_THROTTLE),
      clock.elapsedTime,
    );
    smoke.blow(during(fired, 0, SMOKE_BUILDS_SECONDS), ejection.seconds);
  });

  return (
    <>
      <primitive object={dust.sprite} />
      <primitive object={smoke.sprite} />
    </>
  );
};
