import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useLayoutEffect } from "react";
import type { Scene } from "three/webgpu";
import { type StationName, useRoute } from "@/router";
import { useInstance } from "@/scene/useInstance";
import { useHangar } from "./hangarContext";
import { JetLight } from "./JetLight";

/** Where the jet is worked on, and has more light than a silhouette. */
const AT_WORK = new Set<StationName>(["jet", "cockpit"]);

/** Gives the hangar's light to what is lit as it is drawn: the jet. */
export const Environment: FC = () => {
  const { lighting, reflection } = useHangar();
  const scene = useThree((state) => state.scene) as unknown as Scene;
  const invalidate = useThree((state) => state.invalidate);
  const isAtWork = AT_WORK.has(useRoute().station);
  const light = useInstance(() => new JetLight(lighting), [lighting]);

  useLayoutEffect(() => {
    scene.environmentNode = light.node;

    return () => {
      scene.environmentNode = null;
    };
  }, [scene, light]);

  useEffect(() => {
    light.setAtWork(isAtWork);
    invalidate();
  }, [light, isAtWork, invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (!light.update(deltaSeconds)) return;

    reflection.touch();
    invalidate();
  });

  return null;
};
