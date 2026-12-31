import type { Flight, VolumeTarget } from "@aeronautic/core";
import type { WingVapor as Vapour } from "@aeronautic/wing-vapor";
import {
  WingVapor,
  WingVaporCapture,
  WingVaporDefaults,
  WingVaporTipVortices,
} from "@aeronautic/wing-vapor/react";
import { useThree } from "@react-three/fiber";
import { type FC, type Ref, useMemo } from "react";
import type { Mesh, Object3D } from "three";
import { useQuality } from "@/quality";
import { isHeadset } from "@/quality/isHeadset";
import { solidScene } from "../clouds/solidScene";
import { useAirLight } from "./AirLight";
import { amountsOf } from "./amounts";
import { useNearVolumes } from "./NearVolumesScope";
import { canHaveExtra } from "./useExtras";

/** What is inside of the jet does not shape the air round it. */
const isOutside = (mesh: Mesh): boolean => mesh.visible;

/** Thin and torn: the wing shows through it. */
const LOOK = {
  dropletRadiusMeters: 4.5e-6,
  humiditySpread: 0.16,
  eddyMeters: 0.9,
  // The tips' cores: tighter and stronger than a textbook's, to fog in this air
  tipCoreRadius: 0.012,
  tipCoreShare: 0.7,
};

type WingVapourProps = {
  flight: Flight;
  /** Whose wings they are */
  object: Object3D;
  ref: Ref<Vapour>;
  /** Only the trails of the tips: nothing lies over the wings */
  isTipsOnly?: boolean;
};

/** Whether this device ever draws the trails of the tips with aeronautic. */
export const canHaveTips = (amounts: { mostExtras: number }): boolean =>
  isHeadset() || canHaveExtra("wingVapour", amounts);

/**
 * What a hard turn wrings out of the air, by aeronautic. It is made on any device
 * that may have room for it, and seen while `hasExtra` says so. A headset has room
 * for the trails of the tips alone.
 */
export const WingVapour: FC<WingVapourProps> = ({
  flight,
  object,
  ref,
  isTipsOnly = false,
}) => {
  const { tier } = useQuality();
  const airLight = useAirLight();
  const volumes = useNearVolumes();
  const scene = useThree((state) => state.scene);
  // In VR there is no copy of the picture's depth: `testDepth` hides it instead
  const worn = useMemo(
    () => ({ scene, backdrop: solidScene }) as VolumeTarget,
    [scene],
  );
  const amounts = amountsOf(tier);
  const isMade = isTipsOnly
    ? canHaveTips(amounts)
    : canHaveExtra("wingVapour", amounts);

  if (!isMade) return null;

  return (
    <WingVapor
      ref={ref}
      flight={flight}
      pass={isHeadset() ? worn : (volumes?.pass ?? null)}
      quality="medium"
      {...airLight}
      {...LOOK}
    >
      <WingVaporCapture object={object} filter={isOutside} />
      {isTipsOnly ? <WingVaporTipVortices /> : <WingVaporDefaults />}
    </WingVapor>
  );
};
