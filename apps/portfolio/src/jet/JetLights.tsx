import type { ControlRig } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { exposure_ev100 } from "@aeronautic/lights";
import { Lights } from "@aeronautic/lights/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useMemo } from "react";
import { useJetSettings } from "./settings";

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

/** Keeps frames coming, for the beacons to flash. */
const Flashing: FC = () => {
  const invalidate = useThree((state) => state.invalidate);

  useFrame(() => invalidate());

  return null;
};

/** The jet's position lights, beacons and landing lights, as they are set. */
export const JetLights: FC = () => {
  const rig = useAirframe();
  const lights = useJetSettings((state) => state.lights);
  const lamps = useMemo(
    () =>
      rig?.root.getObjectByName("LIGHT_Landing_C_Anchor") ? lampsOf(rig) : null,
    [rig],
  );
  const switches = useMemo(
    () => ({ ...lights, taxi: lights.landing }),
    [lights],
  );
  const isAnyOn = Object.values(lights).some(Boolean);

  if (lamps === null || !isAnyOn) return null;

  return (
    <>
      <Lights
        airframe={lamps}
        switches={switches}
        illuminate={ILLUMINATE}
        look={LOOK}
        quality="low"
      />
      {lights.anticollision && <Flashing />}
    </>
  );
};
