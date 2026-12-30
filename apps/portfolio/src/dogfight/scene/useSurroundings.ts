import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useMemo, useRef } from "react";
import { type PerspectiveCamera, type Scene, Vector3 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useQuality } from "@/quality";
import { recordPasses } from "@/scene/rehearse";
import { useInstance } from "@aeronautic/core/react";
import { Runways } from "../airfields/Runways";
import { readAirfields } from "../airfields/airfields";
import { CloudView } from "../clouds/cloudView";
import { nothingSolid } from "../clouds/solidScene";
import { type CloudMoment, WornClouds } from "../clouds/WornClouds";
import type { Rules } from "../flight/Rules";
import { Skies } from "../sky/Skies";
import type { Theatre } from "../replay/Theatre";
import { isNightShown, isThermalShown } from "../replay/shownViews";
import type { Ground, GroundLight } from "../ground";
import { isInVr, useVr } from "../vr/useVr";
import { isTurnOfClouds } from "../vr/turns";
import { wornDetail } from "../vr/wornDetail";
import { amountsOf } from "./amounts";
import type { Sea } from "./Sea";
import { showSight } from "./sight";
import { SkyDome } from "./SkyDome";
import { useSurface } from "./useSurface";

/** earthkit's clouds, on the page and in a headset. */
export type CloudsOfBothKinds = {
  sky: CloudView;
  /** The same in a headset */
  worn: WornClouds;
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
 * Makes the clouds, and takes the drawing of the frame from React
 * Three Fiber. A headset draws two pictures at once, and has its clouds drawn
 * before that: see `WornClouds`.
 *
 * Nothing is drawn until it is told to. A frame that lacks a shader waits for it,
 * and so does all else that the graphics card is asked for: also the hangar
 * that this page may be made behind.
 */
const useClouds = (antialias: boolean): CloudsOfBothKinds => {
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.renderer);
  const sky = useInstance(() => new CloudView(antialias ? 4 : 0), [antialias]);
  const worn = useInstance(() => new WornClouds(), []);

  const isDrawn = useRef(false);
  const beginDrawing = useCallback(() => void (isDrawn.current = true), []);

  useFrame(
    ({ camera }) => {
      const eye = camera as PerspectiveCamera;

      const { cinema } = useVr.getState();

      if (isInVr()) nothingSolid(renderer.reversedDepthBuffer);

      if (cinema?.isOn === true) {
        cinema.draw(renderer as WebGPURenderer, scene, eye);
      } else if (isInVr()) renderer.render(scene, eye);
      else if (isDrawn.current) sky.render(renderer, scene, eye);
      else prepareDrawing(sky, renderer as WebGPURenderer, scene, eye);
    },
    { phase: "render" },
  );

  // The same for as long as they are, for what is to begin only once
  return useMemo(
    () => ({ sky, worn, beginDrawing }),
    [sky, worn, beginDrawing],
  );
};

/** What goes by under the eye and over it. */
type Surroundings = {
  dome: SkyDome;
  ground: Ground;
  sea: Sea;
  runways: Runways;
  clouds: CloudsOfBothKinds;
  skies: Skies;
  renderer: WebGPURenderer;
};

/** What the headset's clouds are told of each frame, written over for each */
const moment: CloudMoment = {
  eye: new Vector3(),
  sky: "day",
  seconds: 0,
  pixels: 0,
  isDue: true,
};

/**
 * Has it all go by under the eye.
 * @hot
 */
export const followSurroundings = (
  { dome, ground, sea, runways, clouds, skies, renderer }: Surroundings,
  theatre: Theatre,
  seconds: number,
  camera: PerspectiveCamera,
): void => {
  const { position: eye } = theatre.shown.own;
  const isWorn = isInVr();

  clouds.sky.showSky(theatre.sky);
  skies.follow(theatre, seconds);
  showSight(isNightShown(), isThermalShown(), isWorn);
  dome.follow(camera);
  ground.alsoShow(useVr.getState().picture);
  if (isWorn) ground.fit(wornDetail);
  ground.follow(eye, camera, renderer);
  runways.follow(eye, camera.position, theatre.sky, theatre.shown.own.wind);
  sea.follow(eye, seconds, camera, renderer);
  if (!isWorn) clouds.sky.follow(eye, seconds, camera, renderer);
  if (isWorn) {
    moment.eye = eye;
    moment.sky = theatre.sky;
    moment.seconds = seconds;
    moment.pixels = wornDetail.cloudPixels;
    // On a screen the view may be another from one frame to the next
    moment.isDue = isTurnOfClouds() || useVr.getState().cinema?.isOn === true;
    clouds.worn.draw(renderer, camera, moment);
  } else clouds.worn.visible = false;
};

/** The land, the sea and the clouds, as fine as the device has the strength for. */
export const useSurroundings = (
  rules: Rules,
  light: GroundLight,
): Surroundings => {
  const { tier, antialias } = useQuality();
  const dome = useInstance(() => new SkyDome(), []);
  const { ground, sea } = useSurface(light, tier);
  const runways = useInstance(
    () =>
      new Runways(readAirfields(rules), {
        shade: ground.shades[1],
        lampMeters: amountsOf(tier).runwayLampMeters,
        heightAt: (x, z) => rules.groundHeight(x, z),
      }),
    [rules, ground, tier],
    (made) => made.free(),
  );
  const clouds = useClouds(antialias);
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.renderer) as WebGPURenderer;
  const skies = useInstance(
    () => new Skies(scene, renderer),
    [scene, renderer],
    (made) => made.free(),
  );

  return { dome, ground, sea, runways, clouds, skies, renderer };
};
