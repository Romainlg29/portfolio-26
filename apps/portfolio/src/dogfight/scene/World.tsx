import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { PerspectiveCamera } from "three";
import { type QualityTier, useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { fallenOf } from "../combat/fallenOf";
import { wreckOf } from "../combat/wreckOf";
import type { Theatre } from "../replay/Theatre";
import { CockpitGlass } from "../glass/CockpitGlass";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { lightScene } from "./AirLight";
import { amounts } from "./amounts";
import { Effects } from "./Effects";
import { FlightReady } from "./FlightReady";
import { FIRST } from "./frames";
import { MissileCamera } from "./MissileCamera";
import { MissileBodies } from "./MissileBodies";
import { MissileMotors } from "./MissileMotors";
import { Particles } from "./Particles";
import { Gusts } from "./Gusts";
import { PilotCamera } from "./PilotCamera";
import { LowPasses } from "./LowPasses";
import { Wisps } from "./Wisps";
import { followSurroundings, useSurroundings } from "./useSurroundings";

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

/** Holds the camera in the visitor's own cockpit, or behind their missile. */
const useSeat = (dogfight: Dogfight) =>
  useInstance(
    () => {
      const pilot = new PilotCamera(dogfight.combat, isCalm());
      const gusts = new Gusts(dogfight, isCalm());
      const chase = new MissileCamera((x, z) =>
        dogfight.rules.groundHeight(x, z),
      );
      const { missileWatch, own } = dogfight.combat;
      const chased = {
        position: own.position,
        velocity: own.velocity,
        isOver: false,
      };

      return {
        /** @hot */
        place(
          camera: PerspectiveCamera,
          seconds: number,
          eyeSeconds: number,
        ): void {
          const { watched } = missileWatch;

          if (watched) {
            chased.position = watched.missile.follower.position;
            chased.velocity = watched.missile.follower.velocity;
            chased.isOver = watched.endedSeconds !== null;
            chase.place(camera, chased, own.position, seconds);

            return;
          }

          chase.cut();
          pilot.place(camera, seconds, eyeSeconds);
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
  const { particles: most } = amounts[tier];
  const surroundings = useSurroundings(dogfight.rules);
  const { dome, ground, sea, skies } = surroundings;
  const particles = useInstance(() => new Particles(most), [most]);
  const wisps = useInstance(() => new Wisps(), []);
  const { missiles, motors } = useMissiles(tier);
  const effects = useEffects(particles, tier, { dogfight, theatre });
  const seat = useSeat(dogfight);

  useLit(display);

  useFrame((state, delta) => {
    const camera = state.camera as PerspectiveCamera;
    const { stage, mode, isPaused } = useDogfight.getState();
    // Only a fight in the page can wait for the visitor
    const isStill = isPaused && mode === "training";
    const passed = isStill ? 0 : Math.min(delta, LONGEST_FRAME_SECONDS);
    const seconds = isStill ? 0 : theatre.advance(camera, passed);

    // The pilot still turns to what there is to read
    if (isStill) combat.lookOn(delta);
    theatre.pace = delta > 0 ? seconds / delta : 1;

    const { shown, isReplaying, isOutside } = theatre;
    const { own } = shown;

    (isReplaying ? theatre : seat).place(camera, seconds, delta);
    followSurroundings(surroundings, own.position, seconds, state);
    wisps.follow(own);
    particles.follow(own.position, seconds);
    if (stage === "fight" || isReplaying) {
      effects.advance(shown, seconds, !isOutside);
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
