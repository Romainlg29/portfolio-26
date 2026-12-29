import { type FC, useCallback } from "react";
import { usePress } from "@/shell/usePress";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { nextAngle, useSpectator } from "../combat/useSpectator";
import { SHOT_WORDS } from "./film/filmWords";

type BarProps = { dogfight: Dogfight };

/** Whom to watch, and from where. */
const Keys: FC<BarProps> = ({ dogfight }) => {
  const angle = useSpectator((state) => state.angle);
  const isApart = useDogfight((state) => state.watching !== null);
  const { name, title } = SHOT_WORDS[angle];
  const nextJet = usePress(
    useCallback(() => dogfight.combat.spectator.next(), [dogfight]),
  );
  const nextCamera = usePress(nextAngle);
  const leave = usePress(
    useCallback(() => dogfight.leaveFight(), [dogfight]),
    "lift",
  );

  return (
    <div className="watch-bar" role="group" aria-label="Watching live">
      <button type="button" className="key glass glass-key" {...nextJet}>
        Next jet
      </button>
      <button
        type="button"
        className="key glass glass-key"
        title={title}
        {...nextCamera}
      >
        Camera: {name}
      </button>
      <button type="button" className="key glass glass-key" {...leave}>
        {isApart ? "Stop watching" : "Leave"}
      </button>
    </div>
  );
};

/** Under a fight that the visitor only watches: lost, or never in it. */
export const WatchBar: FC<BarProps> = ({ dogfight }) => {
  const isOn = useDogfight(
    ({ stage, isPaused, isOut }) => stage === "fight" && !isPaused && isOut,
  );

  return isOn ? <Keys dogfight={dogfight} /> : null;
};
