import { useAirframe } from "@aeronautic/controls/react";
import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import type { FC } from "react";
import type { Suffered } from "../combat/pieces";
import { WingParts } from "./breakableJet";
import { AT_ONCE } from "./frames";

type ShownWingsProps = {
  /** Asked each frame: what is shown can be another jet than before */
  readSuffered: () => Suffered;
};

/** Has the jet round it lack what it lost: a wing, or a bit of one. */
export const ShownWings: FC<ShownWingsProps> = ({ readSuffered }) => {
  const { root } = useAirframe();
  const parts = useInstance(() => new WingParts(root), [root]);

  useFrame(() => parts.show(readSuffered()), AT_ONCE);

  return null;
};
