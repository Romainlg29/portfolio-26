import type { Flight } from "@aeronautic/core";
import type { WingVapor } from "@aeronautic/wing-vapor";
import { useFrame } from "@react-three/fiber";
import { type FC, useRef } from "react";
import type { Object3D } from "three";
import { isHeadset } from "@/quality/isHeadset";
import { isLost } from "../combat/parts";
import type { InFull, Theatre } from "../replay/Theatre";
import { AT_ONCE } from "./frames";
import { testDepth } from "./testDepth";
import { hasExtra } from "./useExtras";
import { WingVapour } from "./WingVapour";

type TipTrailsProps = {
  theatre: Theatre;
  who: InFull;
  flight: Flight;
  /** The jet whose wings they are */
  object: Object3D;
};

/**
 * The trails of the tips by themselves, where all of `WingVapour` is not drawn:
 * round the visitor's seat, and in a headset.
 */
export const TipTrails: FC<TipTrailsProps> = ({
  theatre,
  who,
  flight,
  object,
}) => {
  const trails = useRef<WingVapor>(null);

  useFrame(() => {
    const { current } = trails;

    if (!current) return;

    const { isSeen, airframe } = theatre.jetOf(who);

    current.mesh.visible =
      isSeen &&
      (isHeadset() || !theatre.isOutside) &&
      hasExtra("wingVapour") &&
      !isLost(airframe, "leftWing") &&
      !isLost(airframe, "rightWing");
    current.timeScale = theatre.pace;
    testDepth(current.mesh);
  }, AT_ONCE);

  return <WingVapour ref={trails} object={object} flight={flight} isTipsOnly />;
};
