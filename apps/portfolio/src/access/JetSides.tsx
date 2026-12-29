import { type FC, useCallback } from "react";
import { type JetSide, useJetSide } from "@/camera/jetSide";
import { bendGlass } from "@/shell/bendGlass";
import { JET_SIDES } from "./jetTurns";

const SideKey: FC<{ side: JetSide; label: string }> = ({ side, label }) => {
  const isCurrent = useJetSide((state) => state.side === side);
  const press = useCallback(() => useJetSide.getState().lookAt(side), [side]);

  return (
    <button
      type="button"
      aria-current={isCurrent ? "true" : undefined}
      onClick={press}
    >
      {label}
    </button>
  );
};

/** The sides of the jet, always seen beside it: a press goes to one. */
export const JetSides: FC = () => (
  <div
    ref={bendGlass}
    className="jet-sides glass glass-tabs"
    role="group"
    aria-label="Sides of the jet"
  >
    {JET_SIDES.map(({ side, label }) => (
      <SideKey key={side} side={side} label={label} />
    ))}
  </div>
);
