import type { Flight } from "@aeronautic/core";
import type { WingVapor as Vapour } from "@aeronautic/wing-vapor";
import {
  WingVapor,
  WingVaporCapture,
  WingVaporDefaults,
} from "@aeronautic/wing-vapor/react";
import type { FC, Ref } from "react";
import type { Mesh, Object3D } from "three";
import { useQuality } from "@/quality";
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
};

type WingVapourProps = {
  flight: Flight;
  /** Whose wings they are */
  object: Object3D;
  ref: Ref<Vapour>;
};

/**
 * What a hard turn wrings out of the air, by aeronautic. It is made on any device
 * that may have room for it, and seen while `hasExtra` says so.
 */
export const WingVapour: FC<WingVapourProps> = ({ flight, object, ref }) => {
  const { tier } = useQuality();
  const airLight = useAirLight();
  const volumes = useNearVolumes();

  if (!canHaveExtra("wingVapour", amountsOf(tier))) return null;

  return (
    <WingVapor
      ref={ref}
      flight={flight}
      pass={volumes?.pass ?? null}
      quality="medium"
      {...airLight}
      {...LOOK}
    >
      <WingVaporCapture object={object} filter={isOutside} />
      <WingVaporDefaults />
    </WingVapor>
  );
};
