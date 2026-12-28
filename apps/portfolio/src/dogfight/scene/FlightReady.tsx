import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef, useState } from "react";
import type { Object3D, RenderTarget } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { compilePasses } from "@/scene/rehearse";
import type { Ground } from "../ground";
import { compileHelmet } from "./compileHelmet";
import { useNearVolumes } from "./NearVolumesScope";

/**
 * Flames, contrails, blasts, the smoke of missiles, and the glare of flares, read how far off the picture behind them is.
 * Until a frame was drawn there is no such texture, and what WebGPU then
 * refuses, three takes for the pipeline that it is just making: often the
 * sky's. The frames drawn unseen make theirs, so they show those that are out
 * too.
 */
const isFlame = ({ name, userData }: Object3D): boolean =>
  "afterburnerBatch" in userData ||
  "contrails" in userData ||
  "missileSmoke" in userData ||
  name === "ExplosionsPuffs" ||
  name === "CountermeasuresGlare";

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
 *
 * It begins after the first frame, not with the scene: an `Airframe` puts its jet
 * in just after that, and what is not in it yet is left out.
 */
export const FlightReady: FC<{
  ground: Ground;
  /** What is solid is drawn into it, but in a headset */
  target: RenderTarget;
  onReady: () => void;
}> = ({ ground, target, onReady }) => {
  const get = useThree((state) => state.get);
  const volumes = useNearVolumes();
  const [hasBegun, setHasBegun] = useState(false);
  const [isMade, setIsMade] = useState(false);
  const frames = useRef(0);

  useEffect(() => {
    if (!hasBegun) return;

    let isWanted = true;
    const { scene, camera } = get();
    const renderer = get().renderer as WebGPURenderer;

    const passes = [
      { scene, camera, target: null },
      { scene, camera, target, isOpaqueOnly: true },
    ];

    const compile = async (): Promise<void> => {
      await compilePasses(renderer, passes, {
        isAll: true,
        isLeftOut: isFlame,
      });
      await compileHelmet(renderer, scene, { camera, solid: target });
    };

    void compile().finally(() => {
      if (isWanted) setIsMade(true);
    });

    return () => {
      isWanted = false;
    };
  }, [hasBegun, get, target]);

  useFrame(({ scene }) => {
    if (!hasBegun) setHasBegun(true);
    if (!isMade || !ground.isReady || frames.current > FRAMES) return;

    frames.current += 1;
    // After their own work, which hides them again in the next frame
    showFlames(scene);
    volumes?.rehearse(frames.current === 1);
    if (frames.current === FRAMES) onReady();
  });

  return null;
};
