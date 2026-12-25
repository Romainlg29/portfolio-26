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
import { airLight } from "./AirLight";

/** What is inside of the jet does not shape the air round it. */
const isOutside = (mesh: Mesh): boolean => mesh.visible;

type WingVapourProps = {
  flight: Flight;
  /** Whose wings they are */
  object: Object3D;
  ref: Ref<Vapour>;
};

/** What a hard turn wrings out of the air, by aeronautic. */
export const WingVapour: FC<WingVapourProps> = ({ flight, object, ref }) => {
  const { tier } = useQuality();

  return (
    <WingVapor
      ref={ref}
      flight={flight}
      quality={tier === "high" ? "medium" : "low"}
      {...airLight}
    >
      <WingVaporCapture object={object} filter={isOutside} />
      <WingVaporDefaults />
    </WingVapor>
  );
};
