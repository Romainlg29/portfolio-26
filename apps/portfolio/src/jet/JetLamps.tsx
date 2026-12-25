import type { ControlRig } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { exposure_ev100 } from "@aeronautic/lights";
import { Lights, type LightsHandle } from "@aeronautic/lights/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useLayoutEffect, useMemo, useState } from "react";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection, WINDOW_LAYER } from "@/hangar";
import { useInstance } from "@/scene/useInstance";
import { USUAL_SHARE } from "./cockpit/lightSwitches";
import { useCockpit } from "./cockpit/useCockpit";
import { LampView } from "./LampView";
import { useJetSettings } from "./settings";
import { useFlashing } from "./useFlashing";
import { useLampDepth } from "./useLampDepth";
import { useReadyDepth, useReadyLamps } from "./useReadyLamps";

/** None lights the scene: the hangar's light is baked, and stays so. */
const ILLUMINATE = { navigation: false, anticollision: false, beams: false };

/** The eye in a hangar whose strips are on, and not on a dark ramp. */
const LOOK = { exposure: exposure_ev100(5.5) };

/** The lamps the model marks, for aeronautic's lights to be put on. */
const lampsOf = (rig: ControlRig) => {
  const at = (name: string) =>
    rig.root.getObjectByName(`LIGHT_${name}_Anchor`)!;

  return {
    navigation: [
      { side: "left", at: at("Nav_L") },
      { side: "right", at: at("Nav_R") },
      { side: "aft", at: at("Nav_Tail_C") },
    ],
    anticollision: [
      { at: at("Strobe_Top_C"), color: "white" },
      { at: at("Strobe_Bottom_C"), color: "red" },
    ],
    beams: [
      { at: at("Landing_C"), lamp: "landing", onGear: true },
      { at: at("Taxi_C"), lamp: "taxi", onGear: true },
    ],
  } as const;
};

/** How bright the position lights are, by their knob in the cockpit. */
const useNavigationDials = () => {
  const share = useCockpit(({ knobs }) => knobs["navigation-light"] ?? 0);
  const scale = share / USUAL_SHARE;

  return useMemo(() => ({ scale }), [scale]);
};

/** The lamps themselves, and what of their code is not fetched at first. */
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
  const lamps = useMemo(
    () =>
      rig?.root.getObjectByName("LIGHT_Landing_C_Anchor") ? lampsOf(rig) : null,
    [rig],
  );
  const { navigation, anticollision, landing } = switched;
  const switches = useMemo(
    () => ({ navigation, anticollision: false, landing, taxi: landing }),
    [navigation, landing],
  );
  const dials = useNavigationDials();
  const isReady = useReadyLamps(lights, lamps, view, depth);
  const isSeen = isReady && (navigation || anticollision || landing);

  useReadyDepth(depth, rig?.root ?? null);
  useFlashing(lights, anticollision);
  useLayoutEffect(() => {
    camera.layers.enable(WINDOW_LAYER);
  }, [camera]);
  useLayoutEffect(invalidate, [invalidate, isSeen, switches, dials]);
  // After the floor's own, which says whether anything has moved
  useFrame(({ gl, scene }) => {
    if (!isSeen || !lights) return;

    const renderer = gl as unknown as WebGPURenderer;
    const eye = camera as PerspectiveCamera;

    depth.update(renderer, scene, eye, reflection.drawCount);
    view.update(renderer, eye, lights, reflection.drawCount);
  });

  return lamps === null ? null : (
    <>
      <primitive object={view.overlay} visible={isSeen} />
      <Lights
        ref={setLights}
        airframe={lamps}
        switches={switches}
        navigation={dials}
        illuminate={ILLUMINATE}
        look={LOOK}
        pass={pass}
        quality="low"
      />
    </>
  );
};
