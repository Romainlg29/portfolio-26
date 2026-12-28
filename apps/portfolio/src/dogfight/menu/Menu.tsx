import { type FC, useCallback, useEffect } from "react";
import { BoardMenu } from "../board/BoardMenu";
import type { Dogfight } from "../combat/Dogfight";
import { isPlayground, useDogfight } from "../combat/useDogfight";
import { useEmbed } from "../embed/useEmbed";
import { type OpenFlight, useFlightReplay } from "../replay/useFlightReplay";
import { describeEnding, PLAYGROUND_TITLE, TITLES } from "./endings";
import { useClip } from "../clips/useClip";
import { ClipSheet } from "./ClipSheet";
import { FilmPlayer } from "./FilmPlayer";

type MenuProps = { dogfight: Dogfight };

/** Has the fight begin as soon as this page can show it. */
const Ready: FC<MenuProps> = ({ dogfight }) => {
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

const skipEnd = (): void => useDogfight.setState({ isEndSeen: true });

/** Over the last seconds, which are seen from outside, where no screen is. */
const Ending: FC = () => {
  const result = useDogfight((state) => state.result);
  const isAlone = useDogfight(isPlayground);
  const skip = useCallback((event: KeyboardEvent) => {
    if (!["Escape", "Enter", " "].includes(event.key)) return;

    event.preventDefault();
    skipEnd();
  }, []);

  useEffect(() => {
    addEventListener("keydown", skip);

    return () => removeEventListener("keydown", skip);
  }, [skip]);

  if (!result) return null;

  return (
    <div className="ending">
      <p role="status">
        <strong>{isAlone ? PLAYGROUND_TITLE : TITLES[result.score]}</strong>{" "}
        {describeEnding(result, isAlone)}
      </p>
      <button type="button" className="key" onClick={skipEnd}>
        Skip
      </button>
    </div>
  );
};

/** A whole flight again, or the clip that is made of it. */
const Film: FC<MenuProps & { flight: OpenFlight; hasClip: boolean }> = ({
  dogfight: { film, clips },
  flight,
  hasClip,
}) =>
  hasClip ? (
    <ClipSheet clips={clips} />
  ) : (
    <FilmPlayer film={film} clips={clips} flight={flight} />
  );

/** What there is beside the picture, by where the visitor is. */
export const Menu: FC<MenuProps> = ({ dogfight }) => {
  const stage = useDogfight((state) => state.stage);
  const isEndSeen = useDogfight((state) => state.isEndSeen);
  const isFlight = useEmbed((state) => state.view === "flight");
  const flight = useFlightReplay((state) => state.flight);
  const hasClip = useClip((state) => state.stage !== null);

  return (
    <>
      <BoardMenu dogfight={dogfight} />
      {/* Nothing of a fight is begun before the hangar has let it be seen */}
      {isFlight && stage === "fight" && <Ready dogfight={dogfight} />}
      {isFlight && stage === "debrief" && !isEndSeen && !flight && <Ending />}
      {isFlight && stage !== "fight" && flight && (
        <Film dogfight={dogfight} flight={flight} hasClip={hasClip} />
      )}
    </>
  );
};
