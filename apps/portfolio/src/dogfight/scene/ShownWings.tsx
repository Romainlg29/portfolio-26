import { useAirframe } from "@aeronautic/controls/react";
import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import type { FC } from "react";
import type { Airframe } from "../combat/parts";
import { WingParts } from "./breakableJet";
import { AT_ONCE } from "./frames";

type ShownWingsProps = {
  /** Asked each frame: what is shown can be another jet than before */
  readAirframe: () => Airframe;
};

/** Has the jet round it lack the wings that it lost. */
export const ShownWings: FC<ShownWingsProps> = ({ readAirframe }) => {
  const { root } = useAirframe();
  const parts = useInstance(() => new WingParts(root), [root]);

  useFrame(() => parts.show(readAirframe()), AT_ONCE);

  return null;
};
