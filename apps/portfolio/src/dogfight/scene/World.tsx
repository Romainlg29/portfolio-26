import { useFrame } from "@react-three/fiber";
import { type FC, use, useEffect } from "react";
import type { PerspectiveCamera } from "three";
import { type QualityTier, useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { VisorLight } from "../boot/VisorLight";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import { CockpitGlass } from "../glass/CockpitGlass";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { loadGroundLight } from "../ground";
import { useVr } from "../vr/useVr";
import { amountsOf } from "./amounts";
import { FlightReady } from "./FlightReady";
import { FIRST } from "./frames";
import { loadStoreShapes } from "./storeShapes";
import { followMissiles, useMissiles } from "./useMissiles";
import { MissileCamera } from "./MissileCamera";
import { Gusts } from "./Gusts";
import { PilotCamera } from "./PilotCamera";
import { SonicBooms } from "./SonicBooms";
import { SpectatorCamera } from "./SpectatorCamera";
import { LowPasses } from "./LowPasses";
import { Wisps } from "./Wisps";
import { useFires } from "./useFires";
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

/**
 * What films from outside the jet: the window's own camera, but in a headset one
 * for a screen. Whoever moves a head that is worn makes its wearer sick.
 * @hot
 */
const outsideOf = (eyes: PerspectiveCamera): PerspectiveCamera =>
  useVr.getState().cinema?.camera ?? eyes;

/** Holds the camera in the visitor's own cockpit, or behind their missile. */
const useSeat = (dogfight: Dogfight, booms: SonicBooms) =>
  useInstance(
    () => {
      const pilot = new PilotCamera(dogfight.combat, isCalm());
      const gusts = new Gusts(dogfight.combat, isCalm());
      const groundHeight = (x: number, z: number) =>
        dogfight.rules.groundHeight(x, z);
      const chase = new MissileCamera(groundHeight);
      const outside = new SpectatorCamera(dogfight.combat, groundHeight);
      const { combat } = dogfight;

      return {
        visor: new VisorLight(dogfight.boot),
        /** @hot */
        place(
          camera: PerspectiveCamera,
          seconds: number,
          eyeSeconds: number,
        ): void {
          const { ridden } = combat;

          if (ridden) {
            chase.watch(camera, ridden, combat.own.position, seconds);

            return;
          }

          chase.cut();
          pilot.place(camera, seconds, eyeSeconds);
          gusts.shake(camera, seconds);
        },
        /**
         * Films what is to be seen now: from the seat, or from outside the jet.
         * @returns What it is seen by
         * @hot
         */
        look(
          theatre: Theatre,
          eyes: PerspectiveCamera,
          seconds: number,
          eyeSeconds: number,
        ): PerspectiveCamera {
          const { isReplaying, isSpectating } = theatre;
          const isOutside = isReplaying || isSpectating;
          const camera = isOutside ? outsideOf(eyes) : eyes;

          booms.release();
          if (isSpectating) outside.place(camera, seconds);
          else if (isReplaying) theatre.place(camera, seconds);
          else this.place(camera, seconds, eyeSeconds);
          booms.follow(
            camera,
            seconds,
            combat.head.worn !== null && camera === eyes,
          );
          useVr.getState().cinema?.show(isOutside);

          return camera;
        },
        free: () => pilot.free(),
      };
    },
    [dogfight, booms],
    (seat) => seat.free(),
  );

const useBooms = (theatre: Theatre): SonicBooms => {
  const booms = useInstance(() => new SonicBooms(theatre, isCalm()), [theatre]);

  useEffect(() => booms.connect(), [booms]);

  return booms;
};

const lightFor = ({ rules }: Dogfight, tier: QualityTier) =>
  loadGroundLight(rules, amountsOf(tier).shadeStride);

/** What goes by in a frame: one of the video's, while a clip is made. */
const stepOf = ({ clips }: Dogfight, delta: number): number =>
  clips.stepOf(Math.min(delta, LONGEST_FRAME_SECONDS));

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
  const { tier } = useQuality();
  // First of all: what is made before a pause is made again after it
  const lighting = lightFor(dogfight, tier);
  const shapes = use(loadStoreShapes());
  const surroundings = useSurroundings(dogfight.rules, use(lighting));
  const { dome, ground, sea, runways, clouds, skies } = surroundings;
  const wisps = useInstance(() => new Wisps(), []);
  const missiles = useMissiles(tier, theatre, shapes);
  const fires = useFires(tier, theatre, dogfight.rules);
  const { particles } = fires;
  const booms = useBooms(theatre);
  const seat = useSeat(dogfight, booms);

  useEffect(() => display.connect(), [display]);

  useFrame((state, delta) => {
    const eyes = state.camera as PerspectiveCamera;
    const { stage, mode, isPaused } = useDogfight.getState();
    // Only a fight in the page can wait for the visitor
    const isStill = isPaused && mode === "training";
    const passed = isStill ? 0 : stepOf(dogfight, delta);
    const seconds = isStill ? 0 : theatre.advance(outsideOf(eyes), passed);

    dogfight.school.advance(seconds);
    // The pilot still turns to what there is to read
    if (isStill) dogfight.combat.lookOn(delta);
    theatre.pace = delta > 0 ? seconds / delta : 1;

    const { shown, isReplaying } = theatre;
    const { own } = shown;
    const camera = seat.look(theatre, eyes, seconds, delta);

    followSurroundings(surroundings, theatre, seconds, camera);
    wisps.follow(own);
    fires.advance(seconds, stage === "fight" || isReplaying);
    followMissiles(missiles, shown, seconds, theatre.pace);
    seat.visor.follow(state.renderer, ground, seconds, delta);
    display.draw(camera, seconds);
  }, FIRST);

  return (
    <>
      <primitive object={dome} />
      <primitive object={clouds.sky.object} />
      <primitive object={ground} />
      <primitive object={runways} />
      <primitive object={sea} />
      <primitive object={clouds.worn} />
      <primitive object={skies} />
      <primitive object={wisps} />
      <primitive object={particles} />
      <primitive object={fires.object} />
      <LowPasses dogfight={dogfight} theatre={theatre} particles={particles} />
      <primitive object={missiles.group} />
      <CockpitGlass
        combat={dogfight.combat}
        theatre={theatre}
        sky={clouds.sky}
      />
      <FlightReady ground={ground} clouds={clouds} onReady={onReady} />
    </>
  );
};
