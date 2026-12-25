import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef, useState } from "react";
import type { Object3D } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { compilePasses } from "@/scene/rehearse";
import type { Ground } from "../ground";

/**
 * Flames, and the glare of flares, read how far off the picture behind them is.
 * Until a frame was drawn there is no such texture, and what WebGPU then
 * refuses, three takes for the pipeline that it is just making: often the
 * sky's. The frames drawn unseen make theirs, so they show those that are out
 * too.
 */
const isFlame = ({ name, userData }: Object3D): boolean =>
  "afterburnerBatch" in userData || name === "CountermeasuresGlare";

const showFlames = (scene: Object3D): void =>
  scene.traverse((object) => {
    if (isFlame(object)) object.visible = true;
  });

/** Frames drawn with everything made, before anybody is shown one. */
const FRAMES = 2;

/**
 * Makes every shader first, what is out of sight with them: none is then left
 * to be made in the midst of a fight, when a missile is first launched. The land
 * comes in tiles, and those in sight are waited for.
 */
export const FlightReady: FC<{ ground: Ground; onReady: () => void }> = ({
  ground,
  onReady,
}) => {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const [isMade, setIsMade] = useState(false);
  const frames = useRef(0);

  useEffect(() => {
    let isWanted = true;

    void compilePasses(renderer, [{ scene, camera, target: null }], {
      isAll: true,
      isLeftOut: isFlame,
    }).finally(() => {
      if (isWanted) setIsMade(true);
    });

    return () => {
      isWanted = false;
    };
  }, [renderer, scene, camera]);

  useFrame(() => {
    if (!isMade || !ground.isReady || frames.current > FRAMES) return;

    frames.current += 1;
    // After their own work, which hides them again in the next frame
    showFlames(scene);
    if (frames.current === FRAMES) onReady();
  });

  return null;
};
