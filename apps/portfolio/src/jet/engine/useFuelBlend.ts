import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { useFloorReflection } from "@/hangar";
import { FuelBlend } from "@/hangar/flameColors";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { useEngines } from "../engines";
import { useFuel } from "../fuel";

/**
 * Has the flames, and all that they light, follow the fuel that is chosen: at
 * once when nothing burns, or for who asked for less motion.
 */
export const useFuelBlend = (): void => {
  const blend = useInstance(() => new FuelBlend(useFuel.getState().fuel), []);
  const reflection = useFloorReflection();
  const invalidate = useThree((state) => state.invalidate);
  const isStill = useMemo(isCalm, []);

  useEffect(
    () =>
      useFuel.subscribe(({ fuel }) => {
        blend.turnTo(fuel);
        if (isStill || useEngines.getState().phase === "off") blend.settle();
        reflection.touch();
        invalidate();
      }),
    [blend, reflection, invalidate, isStill],
  );
  useFrame((_state, deltaSeconds) => {
    if (!blend.step(deltaSeconds)) return;

    reflection.touch();
    invalidate();
  });
};
