import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useLayoutEffect } from "react";
import type { Scene } from "three/webgpu";
import { isCalm } from "@/scene/isCalm";
import { usePlace } from "@/stage/useAct";
import { useHangar } from "./hangarContext";
import { lightTheJet } from "./JetLight";

/**
 * Gives the hangar's light to what is lit as it is drawn, the jet, and turns
 * all of it to the mood of the station.
 */
export const Environment: FC = () => {
  const { lighting, reflection } = useHangar();
  const scene = useThree((state) => state.scene) as unknown as Scene;
  const invalidate = useThree((state) => state.invalidate);
  const station = usePlace();

  useLayoutEffect(() => {
    scene.environmentNode = lightTheJet(lighting);

    return () => {
      scene.environmentNode = null;
    };
  }, [scene, lighting]);

  useEffect(() => {
    lighting.mood.turnTo(station, isCalm());
    invalidate();
  }, [lighting, station, invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (!lighting.mood.update(deltaSeconds)) return;

    reflection.touch();
    invalidate();
  });

  return null;
};
