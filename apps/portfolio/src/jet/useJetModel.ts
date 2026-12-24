import { useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type { WebGPURenderer } from "three/webgpu";
import type { JetLevel } from "@/quality";
import { type JetModel, loadJet, prepareJet } from "./jetModels";

/**
 * The lightest level that stands on its wheels, at 800 kB: the ones after it
 * are for a jet in flight, and have no landing gear.
 */
const FIRST_LEVEL: JetLevel = 2;

/**
 * The jet at a level: a light one at once, then the level asked for as soon
 * as it is here and its shaders are ready.
 */
export const useJetModel = (level: JetLevel): JetModel | null => {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const [model, setModel] = useState<JetModel | null>(null);
  const isEmpty = useRef(true);

  useEffect(() => {
    let isWanted = true;

    const show = async (next: JetLevel): Promise<void> => {
      const loaded = await loadJet(next);

      if (!isWanted) return;
      await prepareJet(loaded, renderer, camera, scene);
      if (!isWanted) return;

      isEmpty.current = false;
      setModel(loaded);
      invalidate();
    };

    const load = async (): Promise<void> => {
      if (isEmpty.current && level < FIRST_LEVEL) await show(FIRST_LEVEL);
      await show(level);
    };

    void load();

    return () => {
      isWanted = false;
    };
  }, [level, renderer, camera, scene, invalidate]);

  return model;
};
