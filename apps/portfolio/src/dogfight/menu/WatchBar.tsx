import { Button } from "glisse";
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
      <Button className="key" {...nextJet}>
        Next jet
      </Button>
      <Button className="key" title={title} {...nextCamera}>
        Camera: {name}
      </Button>
      <Button className="key" {...leave}>
        {isApart ? "Stop watching" : "Leave"}
      </Button>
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
