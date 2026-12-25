import type { Airframe } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { exposureEv100 } from "@aeronautic/lights";
import {
  AntiCollisionLight,
  LandingLight,
  Lights,
  type LightsHandle,
  NavigationLight,
} from "@aeronautic/lights/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useLayoutEffect, useMemo, useState } from "react";
import type { Object3D, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection, WINDOW_LAYER } from "@/hangar";
import { useInstance } from "@aeronautic/core/react";
import { USUAL_SHARE } from "./cockpit/lightSwitches";
import { useCockpit } from "./cockpit/useCockpit";
import { LampView } from "./LampView";
import { useJetSettings } from "./settings";
import { FLASH, useFlashing } from "./useFlashing";
import { useLampDepth } from "./useLampDepth";
import { useReadyLamps } from "./useReadyLamps";

/** The eye in a hangar whose strips are on, and not on a dark ramp. */
const EXPOSURE = exposureEv100(5.5);

/**
 * Its clock stopped at the first instant of a flash, a beacon is lit whenever
 * it is switched on.
 */
const TIME_SCALE = 0;

const POSITIONS = [
  { side: "left", name: "Nav_L" },
  { side: "right", name: "Nav_R" },
  { side: "aft", name: "Nav_Tail_C" },
] as const;
const BEACONS = [
  { color: "white", name: "Strobe_Top_C" },
  { color: "red", name: "Strobe_Bottom_C" },
] as const;
const BEAMS = [
  { lamp: "landing", name: "Landing_C" },
  { lamp: "taxi", name: "Taxi_C" },
] as const;

/** None lights the scene: the hangar's light is baked, and stays so. */
const ILLUMINATES = false;

/** Where the model marks a lamp, for aeronautic's to be put on. */
const markOf = (rig: Airframe, name: string): Object3D | undefined =>
  rig.root.getObjectByName(`LIGHT_${name}_Anchor`);

/** How bright the position lights are, by their knob in the cockpit. */
const useNavigationScale = (): number =>
  useCockpit(({ knobs }) => knobs["navigation-light"] ?? 0) / USUAL_SHARE;

/** Every lamp of a jet, on where its model marks it. */
const Lamps: FC<{
  airframe: Airframe;
  isFlashing: boolean;
  /** How bright the position lights are */
  scale: number;
}> = ({ airframe, isFlashing, scale }) => {
  const { navigation, landing } = useJetSettings((state) => state.lights);

  return (
    <>
      {POSITIONS.map(({ side, name }) => (
        <NavigationLight
          key={side}
          side={side}
          target={markOf(airframe, name)}
          on={navigation}
          illuminates={ILLUMINATES}
          intensityScale={scale}
        />
      ))}
      {BEACONS.map(({ color, name }) => (
        <AntiCollisionLight
          key={color}
          color={color}
          target={markOf(airframe, name)}
          on={isFlashing}
          illuminates={ILLUMINATES}
          {...FLASH}
        />
      ))}
      {BEAMS.map(({ lamp, name }) => (
        <LandingLight
          key={lamp}
          lamp={lamp}
          target={markOf(airframe, name)}
          on={landing}
          illuminates={ILLUMINATES}
          onGear
        />
      ))}
    </>
  );
};

/** The lamps, and what of their code is not fetched at first. */
export const JetLamps: FC = () => {
  const rig = useAirframe();
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const reflection = useFloorReflection();
  const switched = useJetSettings((state) => state.lights);
  const [lights, setLights] = useState<LightsHandle | null>(null);
  const depth = useLampDepth();
  const view = useInstance(() => new LampView(), []);
  const pass = useMemo(() => view.passBehind(depth.texture), [view, depth]);
  const airframe = markOf(rig, "Landing_C") ? rig : null;
  const { navigation, anticollision, landing } = switched;
  const isFlashing = useFlashing(anticollision);
  const scale = useNavigationScale();
  const isReady = useReadyLamps(lights, airframe, view, depth);
  const isSeen = isReady && (navigation || anticollision || landing);

  useLayoutEffect(() => {
    camera.layers.enable(WINDOW_LAYER);
  }, [camera]);
  // After the lamps' own, which switch them
  useLayoutEffect(() => {
    view.touch();
    invalidate();
  }, [view, invalidate, airframe, isSeen, isFlashing, scale, switched]);
  // After the floor's own, which says whether anything has moved
  useFrame(({ gl, scene }) => {
    if (!isSeen) return;

    const renderer = gl as unknown as WebGPURenderer;
    const eye = camera as PerspectiveCamera;

    depth.update(renderer, scene, eye, reflection.drawCount);
    view.update(renderer, eye, reflection.drawCount);
  });

  return airframe === null ? null : (
    <>
      <primitive object={view.overlay} visible={isSeen} />
      <Lights
        ref={setLights}
        exposure={EXPOSURE}
        timeScale={TIME_SCALE}
        pass={pass}
        quality="low"
      >
        <Lamps airframe={airframe} isFlashing={isFlashing} scale={scale} />
      </Lights>
    </>
  );
};
