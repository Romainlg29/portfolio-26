import { type FC, memo, useCallback, useEffect, useRef } from "react";
import { useInstance } from "@aeronautic/core/react";
import {
  FilmLabels,
  type LabelName,
  MISSILE_LABELS,
} from "../../replay/FilmLabels";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFilmOptions } from "../../replay/useFilmOptions";
import type { FilmedJet, Team } from "../../replay/roster";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { keepFocus } from "../keepFocus";
import { CameraDrag } from "./CameraDrag";
import { isPutAway, showControls, useFilmPanel } from "./useFilmPanel";
import { useOverlay } from "./useOverlay";

type LabelsProps = { film: FlightReplay; labels: FilmLabels };

const MISSILES = Array.from({ length: MISSILE_LABELS }, (_none, i) => i);

type LabelProps = {
  labels: FilmLabels;
  name: LabelName;
  team?: Team;
  onChoose: () => void;
  children: string;
};

/** The keys below do the same, so nobody has to come by these. */
const Label: FC<LabelProps> = ({ labels, name, team, onChoose, children }) => {
  const keep = useCallback(
    (label: HTMLButtonElement | null) => labels.keep(name, label),
    [labels, name],
  );

  return (
    <button
      ref={keep}
      type="button"
      className="film-label"
      data-team={team}
      tabIndex={-1}
      hidden
      onMouseDown={keepFocus}
      onClick={onChoose}
    >
      {children}
    </button>
  );
};

const MissileLabel: FC<LabelsProps & { label: number }> = ({
  film,
  labels,
  label,
}) => {
  const choose = useCallback(() => {
    const id = labels.missileOf(label);

    if (id !== null) film.followMissile(id);
  }, [film, labels, label]);

  return (
    <Label labels={labels} name={label} onChoose={choose}>
      Missile
    </Label>
  );
};

const JetLabel: FC<LabelsProps & { jet: FilmedJet }> = ({
  film,
  labels,
  jet: { who, callsign, team },
}) => {
  const choose = useCallback(() => film.follow(who), [film, who]);

  return (
    <Label labels={labels} name={who} team={team} onChoose={choose}>
      {callsign}
    </Label>
  );
};

const Labels = memo<{ film: FlightReplay; jets: OpenFlight["jets"] }>(
  ({ film, jets }) => {
    const labels = useInstance(() => new FilmLabels(), []);

    useOverlay(film, labels);

    return (
      <>
        {jets.map((jet) => (
          <JetLabel key={jet.who} film={film} labels={labels} jet={jet} />
        ))}
        {MISSILES.map((label) => (
          <MissileLabel key={label} film={film} labels={labels} label={label} />
        ))}
      </>
    );
  },
);

Labels.displayName = "Labels";

/**
 * A click plays or waits. A finger's brings the controls, or puts them away
 * while there is something to watch.
 */
const press = (film: FlightReplay, isTouch: boolean): void => {
  const panel = useFilmPanel.getState();

  if (panel.sheet !== null) useFilmPanel.setState({ sheet: null });
  else if (isTouch ? isPutAway(panel) : panel.isBare) showControls();
  else if (isTouch) {
    useFilmPanel.setState({ isIdle: useFlightReplay.getState().isPlaying });
  } else film.togglePlay();
};

/**
 * The picture of a flight that is shown again: a drag turns the camera, a wheel
 * or two fingers go nearer, and a press on a name follows it.
 */
export const FilmStage: FC<{ film: FlightReplay }> = ({ film }) => {
  const stage = useRef<HTMLDivElement>(null);
  const jets = useFlightReplay((state) => state.flight?.jets);
  const hasNames = useFilmOptions((state) => state.hasNames);
  const isBare = useFilmPanel((state) => state.isBare);
  const isAlone = useFilmPanel(isPutAway);
  const drag = useInstance(
    () => new CameraDrag(film, (isTouch) => press(film, isTouch)),
    [film],
  );

  useEffect(() => drag.connect(stage.current!), [drag]);

  return (
    <div className="film-stage" data-alone={isAlone || undefined} aria-hidden>
      <div ref={stage} />
      {jets && hasNames && !isBare && <Labels film={film} jets={jets} />}
    </div>
  );
};
