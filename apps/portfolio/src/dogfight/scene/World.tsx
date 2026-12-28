import { useFrame } from "@react-three/fiber";
import { type FC, use, useEffect } from "react";
import { type PerspectiveCamera, Vector3 } from "three";
import { useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { VisorLight } from "../boot/VisorLight";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { Other } from "../combat/seats";
import type { Theatre } from "../replay/Theatre";
import { CockpitGlass } from "../glass/CockpitGlass";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { FlightReady } from "./FlightReady";
import { FIRST } from "./frames";
import { loadStoreShapes } from "./storeShapes";
import { followMissiles, useMissiles } from "./useMissiles";
import { BEHIND_JET, MissileCamera } from "./MissileCamera";
import { Gusts } from "./Gusts";
import { PilotCamera } from "./PilotCamera";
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

/** Holds the camera in the visitor's own cockpit, or behind their missile. */
const useSeat = (dogfight: Dogfight) =>
  useInstance(
    () => {
      const pilot = new PilotCamera(dogfight.combat, isCalm());
      const gusts = new Gusts(dogfight.combat, isCalm());
      const groundHeight = (x: number, z: number) =>
        dogfight.rules.groundHeight(x, z);
      const chase = new MissileCamera(groundHeight);
      const beside = new MissileCamera(groundHeight, BEHIND_JET);
      const watched = {
        position: new Vector3(),
        velocity: new Vector3(),
        isOver: false,
      };
      let watchedSeat: Other | null = null;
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
         * Looks after where the visitor's jet was lost, and then flies behind
         * the one that they watch.
         * @hot
         */
        spectate(camera: PerspectiveCamera, seconds: number): void {
          const { own } = combat.shown;
          const { watched: seat } = combat.spectator;

          if (seat !== watchedSeat) beside.cut();
          watchedSeat = seat;
          watched.position.copy(own.position);
          watched.velocity.copy(own.velocity);
          watched.isOver = seat === null;
          beside.place(camera, watched, own.position, seconds);
        },
        free: () => pilot.free(),
      };
    },
    [dogfight],
    (seat) => seat.free(),
  );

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
  // First of all: what is made before a pause is made again after it
  const shapes = use(loadStoreShapes());
  const { tier } = useQuality();
  const surroundings = useSurroundings(dogfight.rules);
  const { dome, ground, sea, clouds, skies } = surroundings;
  const wisps = useInstance(() => new Wisps(), []);
  const missiles = useMissiles(tier, theatre, shapes);
  const fires = useFires(tier, theatre);
  const { particles } = fires;
  const seat = useSeat(dogfight);

  useEffect(() => display.connect(), [display]);

  useFrame((state, delta) => {
    const camera = state.camera as PerspectiveCamera;
    const { stage, mode, isPaused } = useDogfight.getState();
    // Only a fight in the page can wait for the visitor
    const isStill = isPaused && mode === "training";
    const passed = isStill ? 0 : stepOf(dogfight, delta);
    const seconds = isStill ? 0 : theatre.advance(camera, passed);

    // The pilot still turns to what there is to read
    if (isStill) dogfight.combat.lookOn(delta);
    theatre.pace = delta > 0 ? seconds / delta : 1;

    const { shown, isReplaying } = theatre;
    const { own } = shown;

    if (theatre.isSpectating) seat.spectate(camera, seconds);
    else (isReplaying ? theatre : seat).place(camera, seconds, delta);
    followSurroundings(surroundings, theatre, seconds, state);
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
      <primitive object={sea} />
      <primitive object={clouds.puffs} />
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
