import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { isCalm } from "@/scene/isCalm";
import { ENGINE_SIDES, engineReadings, useEngines } from "../engines";
import type { LampDepth } from "../LampDepth";
import { darkenEngines, lightByEngines } from "./flameLight";
import type { NozzleExits } from "./nozzleExits";
import { breathe } from "./plumeLook";
import type { PlumeView } from "./PlumeView";
import type { ReflectedFlames } from "./reflectedFlames";
import type { TunnelAir } from "./useTunnelFire";

/** Between these the pipes come out of the dark. */
const DARK_KELVINS = 480;
const GLOWING_KELVINS = 760;
/** Of the flames, more than this and the floor shows them anew. */
const FLOOR_STEP = 0.015;
/** What the flash of their lighting adds to the flames. */
const FLASH_GAIN = 0.9;

/** What there is to draw when the engines burn. */
export type Fire = {
  view: PlumeView;
  depth: LampDepth;
  flames: ReflectedFlames;
  exits: NozzleExits;
  air: TunnelAir;
};

const shownAt = (kelvins: number): number =>
  Math.min(
    1,
    Math.max(0, (kelvins - DARK_KELVINS) / (GLOWING_KELVINS - DARK_KELVINS)),
  );

/** Puts out the last of their light with the engines. */
const useGoingOut = ({ view, flames }: Fire): void => {
  const reflection = useFloorReflection();
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const putOut = (): void => {
      const { phase } = useEngines.getState();

      if (phase !== "off") return;

      flames.shine(darkenEngines());
      view.overlay.visible = false;
      reflection.touch();
      invalidate();
    };

    return useEngines.subscribe(putOut);
  }, [view, flames, reflection, invalidate]);
};

/** Draws the fire at every frame, by what the engines do. */
export const useBurning = (fire: Fire, isReady: boolean): void => {
  const reflection = useFloorReflection();
  const floorShows = useRef(-1);
  const isStill = useMemo(isCalm, []);

  useGoingOut(fire);
  useFrame(({ gl, scene, camera, clock }) => {
    if (!isReady || useEngines.getState().phase === "off") return;

    const { view, depth, flames, exits, air } = fire;
    const { left, right, exhaustKelvins } = engineReadings;
    const seconds = isStill ? 0 : clock.elapsedTime;
    const renderer = gl as unknown as WebGPURenderer;
    const eye = camera as PerspectiveCamera;
    const shown = shownAt(exhaustKelvins);
    // One number for both, that no trade between them leaves as it was
    const onFloor = left.reheatShare + 2 * right.reheatShare;

    const flash = air.lightUp.flash;

    breathe(engineReadings.reheatShare, seconds);
    flames.shine(lightByEngines(engineReadings, seconds, flash));
    for (const side of ENGINE_SIDES) {
      const { throttle, exhaustKelvins: kelvins } = engineReadings[side];

      exits[side].follow(throttle, shownAt(kelvins) > 0);
    }

    if (Math.abs(onFloor - floorShows.current) > FLOOR_STEP) {
      floorShows.current = onFloor;
      reflection.touch();
    }

    view.strength.value = shown * (1 + flash * FLASH_GAIN);
    view.overlay.visible = shown > 0;
    if (shown === 0) return;

    depth.update(renderer, scene, eye, reflection.drawCount);
    view.update(renderer, eye, seconds);
  });
};
