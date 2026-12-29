import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useRef, useState } from "react";
import type { Object3D, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { isHeadset } from "@/quality/isHeadset";
import { compilePasses, type Pass } from "@/scene/rehearse";
import type { Ground } from "../ground";
import { compileHelmet } from "./compileHelmet";
import { useNearVolumes } from "./NearVolumesScope";
import type { CloudsOfBothKinds } from "./useSurroundings";

/**
 * Flames, contrails, blasts, the smoke of missiles and of jets, flares and what a gun does read
 * how far off the picture behind them is.
 * Until a frame was drawn there is no such texture, and what WebGPU then
 * refuses, three takes for the pipeline that it is just making: often the
 * sky's. The frames drawn unseen make theirs, so they show those that are out
 * too.
 */
const isFlame = ({ name, userData }: Object3D): boolean =>
  "afterburnerBatch" in userData ||
  "contrails" in userData ||
  "missileSmoke" in userData ||
  "countermeasures" in userData ||
  "gunfire" in userData ||
  name === "ExplosionsPuffs" ||
  name === "DamagePuffs" ||
  name.startsWith("BulletImpacts");

const showFlames = (scene: Object3D): void =>
  scene.traverse((object) => {
    if (isFlame(object)) object.visible = true;
  });

/** The frames go on meanwhile, and have the land look for its tiles. */
const untilReady = async (ground: Ground): Promise<void> => {
  while (!ground.isReady) await new Promise(requestAnimationFrame);
};

/** Makes what the land is drawn with, whose tiles come later than all else. */
const compileGround = async (
  renderer: WebGPURenderer,
  ground: Ground,
  passes: readonly Pass[],
): Promise<void> => {
  const parts = [ground, ground.createFading()].filter((part) => part !== null);

  for (const { scene, ...pass } of passes) {
    await compilePasses(
      renderer,
      parts.map((part) => ({ ...pass, scene: part })),
      { inScene: scene },
    );
  }
};

/** Frames drawn with everything made, before anybody is shown one. */
const FRAMES = 2;

/**
 * Makes every shader first, what is out of sight with them: none is then left
 * to be made in the midst of a fight, when a missile is first launched. The land
 * comes in tiles, and those in sight are waited for.
 *
 * It begins after the first frame, not with the scene: an `Airframe` puts its jet
 * in just after that, and what is not in it yet is left out. No frame is drawn
 * before `beginDrawing`, for none to wait for a shader.
 */
export const FlightReady: FC<{
  ground: Ground;
  clouds: CloudsOfBothKinds;
  onReady: () => void;
}> = ({ ground, clouds, onReady }) => {
  const get = useThree((state) => state.get);
  const volumes = useNearVolumes();
  const [hasBegun, setHasBegun] = useState(false);
  const [isMade, setIsMade] = useState(false);
  const frames = useRef(0);

  useEffect(() => {
    if (!hasBegun) return;

    let isWanted = true;
    // What is solid is drawn into it, but in a headset
    const { target } = clouds.sky;
    const { scene, camera } = get();
    const renderer = get().renderer as WebGPURenderer;

    const canvas = { scene, camera, target: null };
    // First what the other one is drawn from
    const passes = [{ scene, camera, target, isOpaqueOnly: true }, canvas];

    // Only who is likely to put one on waits for what a headset draws
    const worn = isHeadset()
      ? clouds.worn.passesOf(renderer, camera as PerspectiveCamera)
      : [];

    const compile = async (): Promise<void> => {
      await compilePasses(renderer, passes, {
        isAll: true,
        hasOutput: true,
        isLeftOut: isFlame,
      });
      await compilePasses(renderer, worn);
      await compileHelmet(renderer, scene, { camera, solid: target });
      await untilReady(ground);
      await compileGround(renderer, ground, passes);
    };

    void compile().finally(() => {
      if (!isWanted) return;

      clouds.beginDrawing();
      setIsMade(true);
    });

    return () => {
      isWanted = false;
    };
  }, [hasBegun, get, ground, clouds]);

  useFrame(({ scene }) => {
    if (!hasBegun) setHasBegun(true);
    if (!isMade || frames.current > FRAMES) return;

    frames.current += 1;
    // After their own work, which hides them again in the next frame
    showFlames(scene);
    volumes?.rehearse(frames.current === 1);
    if (frames.current === FRAMES) onReady();
  });

  return null;
};
