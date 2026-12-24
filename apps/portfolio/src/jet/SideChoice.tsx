import { type FC, useCallback } from "react";
import { type JetSide, useJetSide } from "@/camera";

const sides: readonly { side: JetSide; label: string }[] = [
  { side: "front", label: "Front" },
  { side: "bay", label: "Bay" },
  { side: "rear", label: "Rear" },
];

const SideOption: FC<{ side: JetSide; label: string }> = ({ side, label }) => {
  const isShown = useJetSide((state) => state.side === side);
  const lookAt = useJetSide((state) => state.lookAt);
  const choose = useCallback(() => lookAt(side), [lookAt, side]);

  return (
    <label>
      <input type="radio" name="side" checked={isShown} onChange={choose} />
      <span>{label}</span>
    </label>
  );
};

/** Which side of the jet the camera stands on. */
export const SideChoice: FC = () => (
  <fieldset className="sides">
    <legend className="spoken">View of the jet</legend>
    {sides.map(({ side, label }) => (
      <SideOption key={side} side={side} label={label} />
    ))}
  </fieldset>
);
