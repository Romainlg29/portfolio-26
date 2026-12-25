import { useAirframe } from "@aeronautic/controls/react";
import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import type { FC } from "react";
import type { ShownFight } from "../combat/ShownFight";
import { WingParts } from "./breakableJet";
import { AT_ONCE } from "./frames";

type ShownWingsProps = {
  /** Read each frame: a replay is another fight than the one that was on */
  fight: { readonly shown: ShownFight };
  who: "own" | "foe";
};

/** Has the jet round it lack the wings that it lost. */
export const ShownWings: FC<ShownWingsProps> = ({ fight, who }) => {
  const { root } = useAirframe();
  const parts = useInstance(() => new WingParts(root), [root]);

  useFrame(() => parts.show(fight.shown[who].airframe), AT_ONCE);

  return null;
};
