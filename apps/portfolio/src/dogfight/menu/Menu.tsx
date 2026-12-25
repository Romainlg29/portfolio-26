import { type FC, useEffect } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { isPlayground, useDogfight } from "../combat/useDogfight";
import { useEmbed } from "../embed/useEmbed";
import { Debrief } from "./Debrief";
import { Lobby } from "./Lobby";
import { PauseMenu } from "./PauseMenu";

/** Has the fight begin as soon as this page can show it. */
const Ready: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const opponent = useDogfight((state) => state.opponent);
  const isAway = useDogfight((state) => state.isOpponentAway);
  const isAlone = useDogfight(isPlayground);

  useEffect(() => dogfight.combat.beReady(), [dogfight, opponent]);

  return (
    <p className="versus" role="status" data-away={isAway || undefined}>
      {isAway
        ? `${opponent?.callsign} has lost the line`
        : isAlone
          ? "Playground"
          : `Against ${opponent?.callsign}`}
    </p>
  );
};

/** What is laid over the picture, by where the visitor is. */
export const Menu: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const stage = useDogfight((state) => state.stage);
  const isPaused = useDogfight((state) => state.isPaused);
  const view = useEmbed((state) => state.view);

  // Nothing of a fight is begun before the hangar has let it be seen
  if (view === "rest" || (view === "menu" && stage !== "lobby")) return null;
  if (stage === "lobby") return <Lobby dogfight={dogfight} />;
  if (stage === "debrief") return <Debrief dogfight={dogfight} />;

  return (
    <>
      <Ready dogfight={dogfight} />
      {isPaused && <PauseMenu dogfight={dogfight} />}
    </>
  );
};
