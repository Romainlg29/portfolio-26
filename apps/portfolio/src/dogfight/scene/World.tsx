import { type RootState, useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { PerspectiveCamera, Vector3 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { type QualityTier, useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { CloudView } from "../clouds/cloudView";
import { isInVr } from "../vr/useVr";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { fallenOf } from "../combat/fallenOf";
import { wreckOf } from "../combat/wreckOf";
import type { Theatre } from "../replay/Theatre";
import { CockpitGlass } from "../glass/CockpitGlass";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { lightScene } from "./AirLight";
import { amounts } from "./amounts";
import { Clouds } from "./Clouds";
import { Effects } from "./Effects";
import { FlightReady } from "./FlightReady";
import { FIRST } from "./frames";
import { MissileBodies } from "./MissileBodies";
import { MissileMotors } from "./MissileMotors";
import { Particles } from "./Particles";
import { Gusts } from "./Gusts";
import { PilotCamera } from "./PilotCamera";
import { LowPasses } from "./LowPasses";
import { Wisps } from "./Wisps";
import { SkyDome } from "./SkyDome";
import type { Ground } from "../ground";
import type { Sea } from "./Sea";
import { useSurface } from "./useSurface";

/** The server's clock does not wait, so neither does this one for long. */
const LONGEST_FRAME_SECONDS = 0.25;

type WorldProps = {
  dogfight: Dogfight;
  theatre: Theatre;
  display: HeadUpDisplay;
  /** Called once there is a picture to be shown */
  onReady: () => void;
};

/** Fire for whoever does not come home. */
const showEnding = (
  effects: Effects,
  { combat, rules }: Dogfight,
): (() => void) =>
  useDogfight.subscribe(({ result }, before) => {
    if (!result || result === before.result) return;

    const fallen = fallenOf(result);

    if (fallen.own) effects.explode(combat.own);
    if (fallen.foe) {
      effects.explode(wreckOf(combat.foe, (x, z) => rules.groundHeight(x, z)));
    }
  });

/** Fire and smoke for what happens in the fight, and in its replay. */
const useEffects = (
  particles: Particles,
  tier: QualityTier,
  { dogfight, theatre }: Pick<WorldProps, "dogfight" | "theatre">,
): Effects => {
  const { combat } = dogfight;
  const effects = useInstance(
    () => new Effects(particles, amounts[tier]),
    [particles, tier],
  );

  useEffect(() => theatre.connect(), [theatre]);
  useEffect(
    () =>
      theatre.listen({
        onCut: () => effects.clear(),
        onEvent: (event) => effects.show(event, combat.side, theatre.shown),
        onFall: (wreck) => effects.explode(wreck),
      }),
    [theatre, effects, combat],
  );
  useEffect(() => showEnding(effects, dogfight), [effects, dogfight]);

  return effects;
};

/** Holds the camera in the visitor's own cockpit, where the air shakes it. */
const useSeat = (dogfight: Dogfight) =>
  useInstance(
    () => {
      const pilot = new PilotCamera(dogfight.combat, isCalm());
      const gusts = new Gusts(dogfight, isCalm());

      return {
        /** @hot */
        place(camera: PerspectiveCamera, seconds: number): void {
          pilot.place(camera, seconds);
          gusts.shake(camera, seconds);
        },
        free: () => pilot.free(),
      };
    },
    [dogfight],
    (seat) => seat.free(),
  );

const useMissiles = (tier: QualityTier) => {
  const missiles = useInstance(() => new MissileBodies(), []);
  const motors = useInstance(
    () => new MissileMotors(tier),
    [tier],
    (made) => made.free(),
  );

  return { missiles, motors };
};

/** Lights the scene, and has the display follow the fight. */
const useLit = (display: HeadUpDisplay): void => {
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.renderer);

  useEffect(() => lightScene(scene, renderer), [scene, renderer]);
  useEffect(() => display.connect(), [display]);
};

/** earthkit's clouds, and the simple ones for what cannot draw those. */
type Skies = { clouds: Clouds; sky: CloudView };

/**
 * Makes both kinds of clouds, and takes the drawing of the frame from React
 * Three Fiber. A headset draws two pictures at once, where earthkit's clouds
 * cannot go.
 */
const useClouds = (tier: QualityTier, antialias: boolean): Skies => {
  const { clouds: count } = amounts[tier];
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.renderer);
  const clouds = useInstance(() => new Clouds(count), [count]);
  const sky = useInstance(() => new CloudView(antialias ? 4 : 0), [antialias]);

  useFrame(
    ({ camera }) => {
      if (isInVr()) renderer.render(scene, camera);
      else sky.render(renderer, scene, camera as PerspectiveCamera);
    },
    { phase: "render" },
  );

  return { clouds, sky };
};

/** What goes by under the eye and over it. */
type Surroundings = { ground: Ground; sea: Sea; skies: Skies };

/** @hot */
const followSurroundings = (
  { ground, sea, skies }: Surroundings,
  eye: Vector3,
  seconds: number,
  state: RootState,
): void => {
  const camera = state.camera as PerspectiveCamera;
  const renderer = state.renderer as WebGPURenderer;

  ground.follow(eye, camera, renderer);
  sea.follow(eye, seconds, camera, renderer);
  skies.clouds.visible = isInVr();
  if (skies.clouds.visible) skies.clouds.follow(eye, seconds);
  else skies.sky.follow(eye, seconds, camera, renderer);
};

/**
 * All that is outside of the two jets, and what turns the fight by a frame.
 * The visitor's jet is always at the middle: it is the world that goes by.
 */
export const World: FC<WorldProps> = ({
  dogfight,
  theatre,
  display,
  onReady,
}) => {
  const { tier, antialias } = useQuality();
  const { particles: most } = amounts[tier];
  const dome = useInstance(() => new SkyDome(), []);
  const { ground, sea } = useSurface(dogfight.rules, tier);
  const skies = useClouds(tier, antialias);
  const particles = useInstance(() => new Particles(most), [most]);
  const wisps = useInstance(() => new Wisps(), []);
  const { missiles, motors } = useMissiles(tier);
  const effects = useEffects(particles, tier, { dogfight, theatre });
  const seat = useSeat(dogfight);
  const surroundings = { ground, sea, skies };

  useLit(display);

  useFrame((state, delta) => {
    const camera = state.camera as PerspectiveCamera;
    const { stage, mode, isPaused } = useDogfight.getState();
    // Only a fight in the page can wait for the visitor
    const isStill = isPaused && mode === "training";
    const passed = isStill ? 0 : Math.min(delta, LONGEST_FRAME_SECONDS);
    const seconds = isStill ? 0 : theatre.advance(camera, passed);

    theatre.pace = delta > 0 ? seconds / delta : 1;

    const { shown, isReplaying } = theatre;
    const { own } = shown;

    if (isReplaying) theatre.place(camera, seconds);
    else seat.place(camera, seconds);
    followSurroundings(surroundings, own.position, seconds, state);
    wisps.follow(own);
    particles.follow(own.position, seconds);
    if (stage === "fight" || isReplaying) {
      effects.advance(shown, seconds, !isReplaying);
    }
    missiles.follow(shown);
    motors.follow(shown, theatre.pace);
    display.draw(camera, seconds);
  }, FIRST);

  return (
    <>
      <primitive object={dome} />
      <primitive object={skies.sky.object} />
      <primitive object={ground} />
      <primitive object={sea} />
      <primitive object={skies.clouds} />
      <primitive object={wisps} />
      <primitive object={particles} />
      <LowPasses dogfight={dogfight} theatre={theatre} particles={particles} />
      <primitive object={missiles} />
      <primitive object={motors} />
      <CockpitGlass combat={combat} theatre={theatre} sky={skies.sky} />
      <FlightReady
        ground={ground}
        target={skies.sky.target}
        onReady={onReady}
      />
    </>
  );
};
