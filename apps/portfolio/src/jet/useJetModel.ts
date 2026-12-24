import { useThree } from "@react-three/fiber";
import { use, useEffect, useState } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { warmUp } from "@/loading";
import type { JetLevel } from "@/quality";
import { FIRST_LEVEL, type JetModel, loadJet, prepareJet } from "./jetModels";

/**
 * The jet at a level: a light one with the first picture, then the level asked
 * for as soon as it is here and its shaders are ready.
 */
export const useJetModel = (level: JetLevel): JetModel => {
  const first = use(loadJet(FIRST_LEVEL));
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const [model, setModel] = useState(first);

  useEffect(() => {
    let isWanted = true;

    const show = async (): Promise<void> => {
      const loaded = await loadJet(level);

      if (!isWanted) return;
      await prepareJet(loaded, renderer, camera, scene);
      if (!isWanted) return;

      setModel(loaded);
      invalidate();
      // What stands on it, its screens, dresses it once it is in the scene
      void warmUp(() => prepareJet(loaded, renderer, camera, scene));
    };

    void warmUp(show);

    return () => {
      isWanted = false;
    };
  }, [level, renderer, camera, scene, invalidate]);

  return model;
};
