import {
  type CSSProperties,
  type FC,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import { CLIP_SHOTS, type ClipPart, type ClipShot } from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import type { Who } from "../../combat/seats";
import type { FlightMoment } from "../../replay/flightMoments";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { nameMissile, SHOT_WORDS } from "../film/filmWords";
import { keepFocus } from "../keepFocus";
import { ClipChoice, ClipRow } from "./ClipChoice";
import { changePart, type EditProps, viewBy, viewOf } from "./editing";

/** The missiles that fly while a part is on. One that hits is what there is to see. */
const missilesIn = (
  { fromSeconds, untilSeconds }: ClipPart,
  moments: readonly FlightMoment[],
): readonly FlightMoment[] =>
  moments
    .filter(
      (moment) =>
        moment.type === "launch" &&
        moment.seconds < untilSeconds &&
        moment.untilSeconds > fromSeconds,
    )
    .toSorted((one, other) => Number(other.hasHit) - Number(one.hasHit));

/** Whose it is, and which of theirs if they have several. */
const numberMissile = (
  missiles: readonly FlightMoment[],
  place: number,
  flight: OpenFlight,
): string => {
  const { by, missile } = missiles[place]!;
  const name = nameMissile(missile, flight);
  const theirs = missiles.filter((one) => one.by === by);

  return theirs.length > 1
    ? `${name} ${theirs.indexOf(missiles[place]!) + 1}`
    : name;
};

/** Whom the camera is on: a jet, or a missile for as long as it flies. */
const Followed: FC<Pick<EditProps, "clips"> & { part: ClipPart }> = ({
  clips,
  part,
}) => {
  const flight = useFlightReplay((state) => state.flight);
  const followJet = useCallback(
    (jet: Who) => changePart(clips, { jet, missile: null }),
    [clips],
  );
  const followMissile = useCallback(
    (missile: number) => changePart(clips, viewOf(part, missile)),
    [clips, part],
  );

  if (!flight) return null;

  const missiles = missilesIn(part, flight.moments);

  return (
    <ClipRow name="Follow">
      {flight.jets.map(({ who, callsign }) => (
        <ClipChoice
          key={who}
          value={who}
          isChosen={part.missile === null && part.jet === who}
          onChoose={followJet}
        >
          {callsign}
        </ClipChoice>
      ))}
      {missiles.map(({ missile }, i) =>
        missile === null ? null : (
          <ClipChoice
            key={missile}
            value={missile}
            isChosen={part.missile === missile}
            onChoose={followMissile}
          >
            {numberMissile(missiles, i, flight)}
          </ClipChoice>
        ),
      )}
    </ClipRow>
  );
};

type CardProps = {
  shot: ClipShot;
  isChosen: boolean;
  address: string | null;
  onChoose: (shot: ClipShot) => void;
};

/** A camera, with what it would show just now. */
const CameraCard: FC<CardProps> = ({ shot, isChosen, address, onChoose }) => {
  const { name, title } = SHOT_WORDS[shot];
  const choose = useCallback(() => onChoose(shot), [shot, onChoose]);
  const style = useMemo<CSSProperties>(
    () => (address === null ? {} : { backgroundImage: `url("${address}")` }),
    [address],
  );

  return (
    <button
      type="button"
      className="cut-card"
      title={title}
      aria-pressed={isChosen}
      onMouseDown={keepFocus}
      onClick={choose}
    >
      <i style={style} />
      <span>{name}</span>
    </button>
  );
};

/** From where the part that is seen is filmed. */
export const CameraPanel: FC<EditProps> = ({ film, clips, edit }) => {
  const place = useClip((state) => state.place);
  const part = edit.parts[place]!;
  const { thumbs } = clips.preview;
  const { shape } = edit.format;
  const { jet, missile } = part;
  const { seconds } = film;
  const choose = useCallback(
    (shot: ClipShot) => {
      // A hand goes on from where the camera is
      if (shot === "orbit") film.film("orbit");
      changePart(clips, {
        ...viewBy(part, shot),
        pose: shot === "orbit" ? film.orbit.wanted : null,
      });
    },
    [film, clips, part],
  );

  thumbs.use((state) => state.count);
  useEffect(() => {
    clips.preview.scan(
      CLIP_SHOTS.filter((shot) => shot !== "orbit").map((shot) => ({
        view: viewBy({ shot, jet, missile, pose: null }, shot),
        seconds: film.seconds,
        shape,
      })),
    );
  }, [film, clips, shape, jet, missile]);

  return (
    <>
      <div className="cut-cards" role="group" aria-label="Camera">
        {CLIP_SHOTS.map((shot) => (
          <CameraCard
            key={shot}
            shot={shot}
            isChosen={part.shot === shot}
            address={thumbs.find({
              view: shot === "orbit" ? part : viewBy(part, shot),
              seconds,
              shape,
            })}
            onChoose={choose}
          />
        ))}
      </div>
      <Followed clips={clips} part={part} />
    </>
  );
};
