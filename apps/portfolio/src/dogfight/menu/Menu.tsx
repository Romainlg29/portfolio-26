import { Button } from "glisse";
import { type FC, useCallback, useEffect } from "react";
import { BoardMenu } from "../board/BoardMenu";
import type { Dogfight } from "../combat/Dogfight";
import { type LessonId, lessonOf } from "@/deck/lessons";
import {
  flownDay,
  flownLesson,
  isPlayground,
  skipEnd,
  useDogfight,
} from "../combat/useDogfight";
import { RANK_NAMES } from "@/deck/useRecords";
import type { Matched } from "../net/messages";
import { useEmbed } from "../embed/useEmbed";
import { type OpenFlight, useFlightReplay } from "../replay/useFlightReplay";
import { describeEnding, PLAYGROUND_TITLE, TITLES } from "./endings";
import { useClip } from "../clips/useClip";
import type { Arranger } from "../hud/arrange/Arranger";
import { useVr } from "../vr/useVr";
import { ArrangeBar } from "./ArrangeBar";
import { ClipSheet } from "./ClipSheet";
import { FilmPlayer } from "./film/FilmPlayer";
import { WatchBar } from "./WatchBar";

type MenuProps = { dogfight: Dogfight };
type WholeMenuProps = MenuProps & { arranger: Arranger };

/** A pilot has a rank of the school, and a bot has none. */
const describeOpponent = (opponent: Matched["opponent"] | null): string => {
  const { callsign = "nobody", rating = null, look } = opponent ?? {};
  const rank = rating === null || !look ? "" : `, ${RANK_NAMES[look.rank]}`;

  return `Against ${callsign}${rank}`;
};

const whatIsFlown = (
  lesson: LessonId | null,
  isAlone: boolean,
  opponent: Matched["opponent"] | null,
): string => {
  if (lesson !== null) return `School: ${lessonOf(lesson).name}`;

  return isAlone ? "Playground" : describeOpponent(opponent);
};

/** Says who the visitor flies against. */
const Versus: FC = () => {
  const opponent = useDogfight((state) => state.opponent);
  const isAway = useDogfight((state) => state.isOpponentAway);
  const isAlone = useDogfight(isPlayground);
  const lesson = useDogfight(flownLesson);
  const isDaily = useDogfight((state) => flownDay(state) !== null);
  const isWatching = useDogfight((state) => state.watching !== null);

  // The picture itself says so
  if (isWatching) return null;

  const flown = isDaily
    ? "Daily challenge"
    : whatIsFlown(lesson, isAlone, opponent);

  return (
    <p className="versus" role="status" data-away={isAway || undefined}>
      {isAway ? `${opponent?.callsign} has lost the line` : flown}
    </p>
  );
};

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
    <div className="ending" data-score={isAlone ? undefined : result.score}>
      <p role="status">
        <strong>{isAlone ? PLAYGROUND_TITLE : TITLES[result.score]}</strong>{" "}
        <span>{describeEnding(result, isAlone)}</span>
      </p>
      <Button className="key" onClick={skipEnd}>
        Skip
      </Button>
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
export const Menu: FC<WholeMenuProps> = ({ dogfight, arranger }) => {
  const stage = useDogfight((state) => state.stage);
  const isEndSeen = useDogfight((state) => state.isEndSeen);
  const isFlight = useEmbed((state) => state.view === "flight");
  const flight = useFlightReplay((state) => state.flight);
  const hasClip = useClip((state) => state.stage !== null);
  // Nobody sees the page: the headset has a desk of its own (`CinemaDesk`)
  const isWorn = useVr((state) => state.isShown);

  if (isWorn) return <BoardMenu dogfight={dogfight} />;

  return (
    <>
      <BoardMenu dogfight={dogfight} />
      <ArrangeBar arranger={arranger} />
      {isFlight && stage === "fight" && (
        <>
          <Versus />
          <WatchBar dogfight={dogfight} />
        </>
      )}
      {isFlight && stage === "debrief" && !isEndSeen && !flight && <Ending />}
      {isFlight && stage !== "fight" && flight && (
        <Film dogfight={dogfight} flight={flight} hasClip={hasClip} />
      )}
    </>
  );
};
