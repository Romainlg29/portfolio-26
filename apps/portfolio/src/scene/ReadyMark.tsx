import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";

/** Says when all that is beside it can be drawn: loaded, and its shaders made. */
export const ReadyMark: FC<{ onReady: () => void }> = ({ onReady }) => {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    void renderer.compileAsync(scene, camera).then(() => {
      invalidate();
      requestAnimationFrame(onReady);
    });
  }, [renderer, scene, camera, invalidate, onReady]);

  return null;
};
