import { type FC, useCallback, useEffect, useRef } from "react";
import { useInstance } from "@aeronautic/core/react";
import { type LabelName, MISSILE_LABELS } from "../replay/FilmLabels";
import type { FlightReplay } from "../replay/FlightReplay";
import type { FilmedJet } from "../replay/roster";
import { useFlightReplay } from "../replay/useFlightReplay";
import { CameraDrag } from "./CameraDrag";
import { keepFocus } from "./keepFocus";

type FilmProps = { film: FlightReplay };

const MISSILES = Array.from({ length: MISSILE_LABELS }, (_none, i) => i);

type LabelProps = FilmProps & {
  name: LabelName;
  onChoose: () => void;
  children: string;
};

/** The keys below do the same, so nobody has to come by these. */
const Label: FC<LabelProps> = ({ film, name, onChoose, children }) => {
  const keep = useCallback(
    (label: HTMLButtonElement | null) => film.labels.keep(name, label),
    [film, name],
  );

  return (
    <button
      ref={keep}
      type="button"
      className="film-label"
      data-missile={typeof name === "number" || undefined}
      tabIndex={-1}
      hidden
      onMouseDown={keepFocus}
      onClick={onChoose}
    >
      {children}
    </button>
  );
};

const MissileLabel: FC<FilmProps & { label: number }> = ({ film, label }) => {
  const choose = useCallback(() => {
    const id = film.labels.missileOf(label);

    if (id !== null) film.followMissile(id);
  }, [film, label]);

  return (
    <Label film={film} name={label} onChoose={choose}>
      Missile
    </Label>
  );
};

const JetLabel: FC<FilmProps & { jet: FilmedJet }> = ({
  film,
  jet: { who, callsign },
}) => {
  const isFollowed = useFlightReplay((state) => state.followed === who);
  const follow = useCallback(() => film.follow(who), [film, who]);

  return isFollowed ? null : (
    <Label film={film} name={who} onChoose={follow}>
      {callsign}
    </Label>
  );
};

/**
 * The picture of a flight that is shown again: a drag goes round what is
 * followed, a wheel or two fingers go nearer, and a press on a name follows it.
 */
export const FilmStage: FC<FilmProps & { jets: readonly FilmedJet[] }> = ({
  film,
  jets,
}) => {
  const stage = useRef<HTMLDivElement>(null);
  const drag = useInstance(() => new CameraDrag(film), [film]);

  useEffect(() => drag.connect(stage.current!), [drag]);

  return (
    <div className="film-stage" aria-hidden>
      <div ref={stage} />
      {jets.map((jet) => (
        <JetLabel key={jet.who} film={film} jet={jet} />
      ))}
      {MISSILES.map((label) => (
        <MissileLabel key={label} film={film} label={label} />
      ))}
    </div>
  );
};
