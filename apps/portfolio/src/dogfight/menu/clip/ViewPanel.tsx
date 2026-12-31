import { type FC, useCallback } from "react";
import type { Who } from "../../combat/seats";
import {
  canSplit,
  CLIP_SHOTS,
  type ClipEdit,
  type ClipShot,
  join,
  partsOf,
  placeAt,
  split,
} from "../../clips/clipEdit";
import type { FlightMoment } from "../../replay/flightMoments";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { FilmKey } from "../film/FilmKey";
import { SHOT_WORDS } from "../film/filmWords";
import { ClipChoice, ClipRow } from "./ClipRow";
import { changeView, type EditProps } from "./editing";

/** These show no missile, but the jets. */
const OF_JETS: ReadonlySet<ClipShot> = new Set(["auto", "cinematic"]);

/** The missiles that fly while a view is on. */
const missilesIn = (
  edit: ClipEdit,
  seconds: number,
  moments: readonly FlightMoment[],
): readonly FlightMoment[] => {
  const cut = edit.cuts[placeAt(edit.cuts, seconds)];
  const part = partsOf(edit).find((one) => one.cut === cut);

  if (!part) return [];

  const flying = moments.filter(
    (moment) =>
      moment.type === "launch" &&
      moment.seconds < part.until &&
      moment.untilSeconds > part.from,
  );

  // One that hits is what there is to see
  return flying.toSorted((one, other) => +other.hasHit - +one.hasHit);
};

/** Whose it is, and which of theirs if they have several. */
const nameMissile = (
  missiles: readonly FlightMoment[],
  place: number,
  jets: OpenFlight["jets"],
): string => {
  const { by } = missiles[place]!;
  const theirs = missiles.filter((one) => one.by === by);
  const number =
    theirs.length > 1 ? ` ${theirs.indexOf(missiles[place]!) + 1}` : "";
  const callsign = jets.find(({ who }) => who === by)?.callsign ?? "Jet";

  return by === "own"
    ? `Your missile${number}`
    : `${callsign}: missile${number}`;
};

/** Whom the camera is on: a jet, or a missile for as long as it flies. */
const FollowRow: FC<EditProps & { seconds: number; flight: OpenFlight }> = ({
  film,
  clips,
  edit,
  seconds,
  flight: { jets, moments },
}) => {
  const { jet, missile, shot } = edit.cuts[placeAt(edit.cuts, seconds)]!;
  const followJet = useCallback(
    (who: Who) => changeView({ film, clips }, { jet: who, missile: null }),
    [film, clips],
  );
  const followMissile = useCallback(
    (id: number) =>
      changeView(
        { film, clips },
        { missile: id, ...(OF_JETS.has(shot) ? { shot: "chase" } : {}) },
      ),
    [film, clips, shot],
  );
  const missiles = missilesIn(edit, seconds, moments);

  return (
    <ClipRow name="Follow">
      {jets.map(({ who, callsign }) => (
        <ClipChoice
          key={who}
          value={who}
          isChosen={missile === null && jet === who}
          onChoose={followJet}
        >
          {callsign}
        </ClipChoice>
      ))}
      {missiles.map(({ missile: id }, i) =>
        id === null ? null : (
          <ClipChoice
            key={id}
            value={id}
            isChosen={missile === id}
            onChoose={followMissile}
          >
            {nameMissile(missiles, i, jets)}
          </ClipChoice>
        ),
      )}
    </ClipRow>
  );
};

const CameraRow: FC<Omit<EditProps, "edit"> & { shot: ClipShot }> = ({
  film,
  clips,
  shot,
}) => {
  const choose = useCallback(
    (wanted: ClipShot) => {
      const isRound = wanted === "orbit";

      // It goes on from where the camera is
      if (isRound) film.film("orbit");
      changeView(
        { film, clips },
        {
          shot: wanted,
          pose: isRound ? film.orbit.wanted : null,
          ...(OF_JETS.has(wanted) ? { missile: null } : {}),
        },
      );
    },
    [film, clips],
  );

  return (
    <ClipRow name="Camera">
      {CLIP_SHOTS.map((one) => (
        <ClipChoice
          key={one}
          value={one}
          title={SHOT_WORDS[one].title}
          isChosen={shot === one}
          onChoose={choose}
        >
          {SHOT_WORDS[one].name}
        </ClipChoice>
      ))}
    </ClipRow>
  );
};

/** Has another view begin where the clip is just now, or one go away. */
const CutRow: FC<EditProps & { seconds: number }> = ({
  film,
  clips,
  edit,
  seconds,
}) => {
  const cut = useCallback(
    () => clips.change(split(edit, film.seconds)),
    [film, clips, edit],
  );
  const mend = useCallback(
    () => clips.change(join(edit, film.seconds)),
    [film, clips, edit],
  );

  return (
    <ClipRow name="Cut">
      <FilmKey
        title="Another view from here on"
        isDisabled={!canSplit(edit, seconds)}
        onPress={cut}
      >
        New view from here
      </FilmKey>
      {partsOf(edit).length > 1 && (
        <FilmKey title="One view for this part and the last" onPress={mend}>
          Remove cut
        </FilmKey>
      )}
    </ClipRow>
  );
};

/** From where it is seen. Each part between two cuts has a view of its own. */
export const ViewPanel: FC<EditProps> = (props) => {
  const seconds = useFlightReplay((state) => state.seconds);
  const flight = useFlightReplay((state) => state.flight);
  const { film, clips, edit } = props;

  if (!flight) return null;

  const { shot } = edit.cuts[placeAt(edit.cuts, seconds)]!;

  return (
    <>
      <FollowRow {...props} seconds={seconds} flight={flight} />
      <CameraRow film={film} clips={clips} shot={shot} />
      <CutRow {...props} seconds={seconds} />
    </>
  );
};
