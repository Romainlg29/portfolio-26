import type { ControlRig } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { exposure_ev100 } from "@aeronautic/lights";
import { Lights, type LightsHandle } from "@aeronautic/lights/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Object3D, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { compilePasses, recordPasses } from "@/scene/rehearse";
import { useInstance } from "@/scene/useInstance";
import { LampDepth } from "./LampDepth";
import { useJetSettings } from "./settings";
import { useFlashing } from "./useFlashing";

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

/** Makes the pipelines of the lamps' depth, for all that the jet has on it. */
const useReadyDepth = (depth: LampDepth, jet: Object3D | null): void => {
  const get = useThree((state) => state.get);

  useEffect(() => {
    if (!jet) return;

    const prepare = (): void => {
      const { gl, scene, camera } = get();
      const renderer = gl as unknown as WebGPURenderer;
      const passes = recordPasses(renderer, () =>
        depth.draw(renderer, scene, camera as PerspectiveCamera),
      );

      void compilePasses(renderer, passes, { isAll: true });
    };

    // Its stores come later, when they do
    jet.addEventListener("childadded", prepare);

    return () => jet.removeEventListener("childadded", prepare);
  }, [depth, jet, get]);
};

/** The lamps, held out of sight until what draws them is ready. */
const useReadyLights = (
  lights: LightsHandle | null,
  depth: LampDepth,
  isAnyOn: boolean,
): void => {
  const get = useThree((state) => state.get);
  const [isReady, setIsReady] = useState(false);

  useLayoutEffect(() => {
    if (!lights) return;

    lights.volumes.visible = isReady && isAnyOn;
    get().invalidate();
  }, [lights, isReady, isAnyOn, get]);

  useEffect(() => {
    if (!lights) return;

    const [glare] = [lights.glare.material].flat();
    const { scene } = get();
    const renderer = get().gl as unknown as WebGPURenderer;
    const camera = get().camera as PerspectiveCamera;
    const shade = recordPasses(renderer, () =>
      depth.draw(renderer, scene, camera),
    );

    // Its quads face either way, and never both: once is enough
    if (glare) glare.forceSinglePass = true;

    const own = { scene: lights.volumes, camera, target: null };

    void compilePasses(renderer, shade, { isAll: true })
      .then(() =>
        compilePasses(renderer, [own], { inScene: scene, isAll: true }),
      )
      .then(() => setIsReady(true));
  }, [lights, depth, get]);
};

/** The lamps themselves, and what of their code is not fetched at first. */
export const JetLamps: FC = () => {
  const rig = useAirframe();
  const scene = useThree((state) => state.scene);
  const reflection = useFloorReflection();
  const switched = useJetSettings((state) => state.lights);
  const [lights, setLights] = useState<LightsHandle | null>(null);
  const depth = useInstance(() => new LampDepth(), []);
  const pass = useMemo(() => depth.passIn(scene), [depth, scene]);
  const lamps = useMemo(
    () =>
      rig?.root.getObjectByName("LIGHT_Landing_C_Anchor") ? lampsOf(rig) : null,
    [rig],
  );
  const { navigation, anticollision, landing } = switched;
  const isAnyOn = navigation || anticollision || landing;
  const switches = useMemo(
    () => ({ navigation, anticollision: false, landing, taxi: landing }),
    [navigation, landing],
  );

  useReadyLights(lights, depth, isAnyOn);
  useReadyDepth(depth, rig?.root ?? null);
  useFlashing(lights, anticollision);
  // After the floor's own, which says whether anything has moved
  useFrame(({ gl, camera }) => {
    if (!isAnyOn) return;

    depth.update(
      gl as unknown as WebGPURenderer,
      scene,
      camera as PerspectiveCamera,
      reflection.drawCount,
    );
  });

  return lamps === null ? null : (
    <Lights
      ref={setLights}
      airframe={lamps}
      switches={switches}
      illuminate={ILLUMINATE}
      look={LOOK}
      pass={pass}
      quality="low"
    />
  );
};
