import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef, useState } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { compilePasses } from "@/scene/rehearse";

/** Frames drawn with everything made, before anybody is shown one. */
const FRAMES = 2;

/**
 * Makes every shader first, what is out of sight with them: none is then left
 * to be made in the midst of a fight, when a missile is first launched.
 */
export const FlightReady: FC<{ onReady: () => void }> = ({ onReady }) => {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const [isMade, setIsMade] = useState(false);
  const frames = useRef(0);

  useEffect(() => {
    let isWanted = true;

    void compilePasses(renderer, [{ scene, camera, target: null }], {
      isAll: true,
    }).finally(() => {
      if (isWanted) setIsMade(true);
    });

    return () => {
      isWanted = false;
    };
  }, [renderer, scene, camera]);

  useFrame(() => {
    if (!isMade || frames.current > FRAMES) return;

    frames.current += 1;
    if (frames.current === FRAMES) onReady();
  });

  return null;
};
