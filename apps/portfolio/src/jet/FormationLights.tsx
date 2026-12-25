import { useAirframe } from "@aeronautic/controls/react";
import { useThree } from "@react-three/fiber";
import { type FC, useLayoutEffect } from "react";
import { useCockpit } from "./cockpit/useCockpit";
import { lightFormation } from "./formationGlow";

/** The strips along the jet's sides, as bright as their knob in the cockpit. */
export const FormationLights: FC = () => {
  const rig = useAirframe();
  const share = useCockpit(({ knobs }) => knobs["formation-light"] ?? 0);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!rig) return;

    lightFormation(rig.root, share);
    invalidate();
  }, [rig, share, invalidate]);

  return null;
};
