import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { lightScene } from "./AirLight";
import { amounts } from "./amounts";
import { Clouds } from "./Clouds";
import { Effects } from "./Effects";
import { FIRST } from "./frames";
import { MissileBodies } from "./MissileBodies";
import { Particles } from "./Particles";
import { PilotCamera } from "./PilotCamera";
import { Wisps } from "./Wisps";
import { SkyDome } from "./SkyDome";
import { useSurface } from "./useSurface";

/** The server's clock does not wait, so neither does this one for long. */
const LONGEST_FRAME_SECONDS = 0.25;

type WorldProps = { dogfight: Dogfight; display: HeadUpDisplay };

/** Fire for whoever does not come home. */
const showEnding = (effects: Effects, { combat }: Dogfight): (() => void) =>
  useDogfight.subscribe(({ result }, before) => {
    if (!result || result === before.result) return;

    const { score, ending } = result;
    const isBlast = ["shotDown", "crashed", "collided"].includes(ending);

    if (!isBlast) return;
    if (score !== "won") effects.explode(combat.own);
    if (score !== "lost") effects.explode(combat.foe);
  });

/**
 * All that is outside of the two jets, and what turns the fight by a frame.
 * The visitor's jet is always at the middle: it is the world that goes by.
 */
export const World: FC<WorldProps> = ({ dogfight, display }) => {
  const { combat } = dogfight;
  const { tier } = useQuality();
  const { clouds: count, particles: most, smokeEveryMeters } = amounts[tier];
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const sky = useInstance(() => new SkyDome(), []);
  const { ground, sea } = useSurface(dogfight.rules, tier);
  const clouds = useInstance(() => new Clouds(count), [count]);
  const particles = useInstance(() => new Particles(most), [most]);
  const wisps = useInstance(() => new Wisps(), []);
  const missiles = useInstance(() => new MissileBodies(), []);
  const effects = useInstance(
    () => new Effects(particles, combat, smokeEveryMeters),
    [particles, combat, smokeEveryMeters],
  );
  const seat = useInstance(() => new PilotCamera(combat, isCalm()), [combat]);

  useEffect(() => lightScene(scene, renderer), [scene, renderer]);
  useEffect(() => effects.connect(), [effects]);
  useEffect(() => display.connect(), [display]);
  useEffect(() => showEnding(effects, dogfight), [effects, dogfight]);

  useFrame(({ camera }, delta) => {
    const { stage, mode, isPaused } = useDogfight.getState();
    // Only a fight in the page can wait for the visitor
    const isStill = isPaused && mode === "training";
    const seconds = isStill ? 0 : Math.min(delta, LONGEST_FRAME_SECONDS);

    if (stage !== "fight") combat.coast(seconds);
    else if (!isStill) combat.advance(seconds);

    const { position } = combat.own;

    seat.place(camera as PerspectiveCamera, seconds);
    ground.follow(position);
    sea.follow(position, seconds);
    clouds.follow(position, seconds);
    wisps.follow(combat.own);
    particles.follow(position, seconds);
    effects.advance(stage === "fight" ? seconds : 0);
    missiles.follow(combat);
    display.draw(camera as PerspectiveCamera, seconds);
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
    </>
  );
};
