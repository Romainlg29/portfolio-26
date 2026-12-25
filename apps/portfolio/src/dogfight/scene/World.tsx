import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { type QualityTier, useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { fallenOf } from "../combat/fallenOf";
import { wreckOf } from "../combat/wreckOf";
import type { Theatre } from "../replay/Theatre";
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
import { PilotCamera } from "./PilotCamera";
import { Wisps } from "./Wisps";
import { SkyDome } from "./SkyDome";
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

const useMissiles = (tier: QualityTier) => {
  const missiles = useInstance(() => new MissileBodies(), []);
  const motors = useInstance(
    () => new MissileMotors(tier),
    [tier],
    (made) => made.free(),
  );

  return { missiles, motors };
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
  const { combat } = dogfight;
  const { tier } = useQuality();
  const { clouds: count, particles: most } = amounts[tier];
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const sky = useInstance(() => new SkyDome(), []);
  const { ground, sea } = useSurface(dogfight.rules, tier);
  const clouds = useInstance(() => new Clouds(count), [count]);
  const particles = useInstance(() => new Particles(most), [most]);
  const wisps = useInstance(() => new Wisps(), []);
  const { missiles, motors } = useMissiles(tier);
  const effects = useEffects(particles, tier, { dogfight, theatre });
  const seat = useInstance(() => new PilotCamera(combat, isCalm()), [combat]);

  useEffect(() => lightScene(scene, renderer), [scene, renderer]);
  useEffect(() => display.connect(), [display]);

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
    const { position } = own;

    if (isReplaying) theatre.place(camera, seconds);
    else seat.place(camera, seconds);
    ground.follow(position, camera, renderer);
    sea.follow(position, seconds);
    clouds.follow(position, seconds);
    wisps.follow(own);
    particles.follow(position, seconds);
    if (stage === "fight" || isReplaying) {
      effects.advance(shown, seconds, !isReplaying);
    }
    missiles.follow(shown);
    motors.follow(shown, theatre.pace);
    display.draw(camera, seconds);
  }, FIRST);

  return (
    <>
      <primitive object={sky} />
      <primitive object={ground} />
      <primitive object={sea} />
      <primitive object={clouds} />
      <primitive object={wisps} />
      <primitive object={particles} />
      <primitive object={missiles} />
      <primitive object={motors} />
      <FlightReady ground={ground} onReady={onReady} />
    </>
  );
};
