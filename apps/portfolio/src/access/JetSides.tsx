import { TabBar } from "glisse";
import type { FC } from "react";
import { type JetSide, useJetSide } from "@/camera/jetSide";
import { JET_SIDES } from "./jetTurns";

const TABS = JET_SIDES.map(({ side, label }) => ({ value: side, label }));

const lookAt = (side: string): void =>
  useJetSide.getState().lookAt(side as JetSide);

/** The sides of the jet, always seen beside it: a press or a drag goes to one. */
export const JetSides: FC = () => {
  const side = useJetSide((state) => state.side);

  return (
    <TabBar
      className="jet-sides"
      aria-label="Sides of the jet"
      items={TABS}
      value={side}
      onValueChange={lookAt}
    />
  );
};
