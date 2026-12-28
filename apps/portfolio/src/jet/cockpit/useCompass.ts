import type { Airframe } from "@aeronautic/controls";
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import type { Object3D } from "three";
import { MathUtils } from "three";
import { readFlown } from "./seat";

/** What turns behind the compass's window, about its own X. */
const CARD = "CTRL_Compass_C";

/** Brings a heading under the line the pilot reads it at. */
export const turnCard = (card: Object3D, headingDegrees: number): void => {
  card.rotation.x = MathUtils.degToRad(headingDegrees);
};

/**
 * Has the compass on the dash read where the jet points. It asks for no frame
 * of its own: a parked jet's heading stays.
 */
export const useCompass = (rig: Airframe): void => {
  const card = useMemo(() => rig.surface(CARD)?.node ?? null, [rig]);

  useFrame(() => {
    if (card) turnCard(card, readFlown().headingDegrees);
  });
};
