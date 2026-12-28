import { type RootState, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useMemo, useRef } from "react";
import type { PerspectiveCamera, Scene } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { type QualityTier, useQuality } from "@/quality";
import { recordPasses } from "@/scene/rehearse";
import { useInstance } from "@aeronautic/core/react";
import { CloudView } from "../clouds/cloudView";
import type { Rules } from "../flight/Rules";
import { isStormy } from "../sky/airOf";
import { Skies } from "../sky/Skies";
import type { Theatre } from "../replay/Theatre";
import { useHelmet } from "../hud/useHelmet";
import type { Ground } from "../ground";
import { isInVr, useVr } from "../vr/useVr";
import { amounts } from "./amounts";
import { Clouds } from "./Clouds";
import type { Sea } from "./Sea";
import { showSight } from "./sight";
import { SkyDome } from "./SkyDome";
import { useSurface } from "./useSurface";

/** earthkit's clouds, and the simple ones for what cannot draw those. */
export type CloudsOfBothKinds = {
  puffs: Clouds;
  sky: CloudView;
  /** Lets frames be drawn from now on */
  beginDrawing: () => void;
};

/** All of a frame but the drawing: the pictures' sizes, and what they are of. */
const prepareDrawing = (
  sky: CloudView,
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera,
): void =>
  void recordPasses(renderer, () => sky.render(renderer, scene, camera));

/**
 * Makes both kinds of clouds, and takes the drawing of the frame from React
 * Three Fiber. A headset draws two pictures at once, where earthkit's clouds
 * cannot go.
 *
 * Nothing is drawn until it is told to. A frame that lacks a shader waits for it,
 * and so does all else that the graphics card is asked for: also the hangar
 * that this page may be made behind.
 */
const useClouds = (
  tier: QualityTier,
  antialias: boolean,
): CloudsOfBothKinds => {
  const { clouds: count } = amounts[tier];
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.renderer);
  const puffs = useInstance(() => new Clouds(count), [count]);
  const sky = useInstance(() => new CloudView(antialias ? 4 : 0), [antialias]);

  const isDrawn = useRef(false);
  const beginDrawing = useCallback(() => void (isDrawn.current = true), []);

  useFrame(
    ({ camera }) => {
      const eye = camera as PerspectiveCamera;

      if (isInVr()) renderer.render(scene, eye);
      else if (isDrawn.current) sky.render(renderer, scene, eye);
      else prepareDrawing(sky, renderer as WebGPURenderer, scene, eye);
    },
    { phase: "render" },
  );

  // The same for as long as they are, for what is to begin only once
  return useMemo(
    () => ({ puffs, sky, beginDrawing }),
    [puffs, sky, beginDrawing],
  );
};

/** What goes by under the eye and over it. */
type Surroundings = {
  dome: SkyDome;
  ground: Ground;
  sea: Sea;
  clouds: CloudsOfBothKinds;
  skies: Skies;
};

/**
 * Has it all go by under the eye.
 * @hot
 */
export const followSurroundings = (
  { dome, ground, sea, clouds, skies }: Surroundings,
  theatre: Theatre,
  seconds: number,
  state: RootState,
): void => {
  const camera = state.camera as PerspectiveCamera;
  const renderer = state.renderer as WebGPURenderer;
  const { position: eye } = theatre.shown.own;
  const isWorn = isInVr();
  const { isNightView, isThermalView } = useHelmet.getState();

  clouds.sky.showSky(theatre.sky);
  skies.follow(theatre, seconds);
  showSight(isNightView, isThermalView, isWorn);
  dome.follow(camera);
  ground.alsoShow(useVr.getState().picture);
  ground.follow(eye, camera, renderer);
  sea.follow(eye, seconds, camera, renderer);
  // Under a storm there are no small ones
  clouds.puffs.visible = isWorn && !isStormy(theatre.sky);
  if (clouds.puffs.visible) clouds.puffs.follow(eye, seconds);
  if (!isWorn) clouds.sky.follow(eye, seconds, camera, renderer);
};

/** The land, the sea and the clouds, as fine as the device has the strength for. */
export const useSurroundings = (rules: Rules): Surroundings => {
  const { tier, antialias } = useQuality();
  const dome = useInstance(() => new SkyDome(), []);
  const { ground, sea } = useSurface(rules, tier);
  const clouds = useClouds(tier, antialias);
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.renderer);
  const skies = useInstance(
    () => new Skies(scene, renderer as WebGPURenderer),
    [scene, renderer],
    (made) => made.free(),
  );

  return { dome, ground, sea, clouds, skies };
};
