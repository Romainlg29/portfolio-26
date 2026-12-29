import { useInstance } from "@aeronautic/core/react";
import { type FC, memo, useCallback, useEffect, useRef } from "react";
import type { Who } from "../../combat/seats";
import {
  FilmNumbers,
  type NumberKey,
  type NumberName,
  NUMBERS,
} from "../../replay/FilmNumbers";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFilmOptions } from "../../replay/useFilmOptions";
import type { FilmedJet, Team } from "../../replay/roster";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { keepFocus } from "../keepFocus";
import { useOverlay } from "./useOverlay";

const WORDS: Readonly<Record<NumberName, string>> = {
  speed: "Speed",
  height: "Height",
  load: "Load",
  range: "Range",
};

type NumbersProps = { numbers: FilmNumbers; who: Who | "missile" };

/** One that another writes in, a few times a second. */
const Written: FC<{ numbers: FilmNumbers; name: NumberKey }> = ({
  numbers,
  name,
}) => {
  const keep = useCallback(
    (element: HTMLElement | null) => numbers.keep(name, element),
    [numbers, name],
  );

  return <dd ref={keep} />;
};

const Numbers: FC<NumbersProps> = ({ numbers, who }) => (
  <dl>
    {NUMBERS.map((name) => (
      <div key={name}>
        <dt>{WORDS[name]}</dt>
        <Written numbers={numbers} name={`${who}-${name}`} />
      </div>
    ))}
  </dl>
);

const Health: FC<{ numbers: FilmNumbers; who: Who }> = ({ numbers, who }) => {
  const keep = useCallback(
    (element: HTMLElement | null) => numbers.keep(`${who}-health`, element),
    [numbers, who],
  );

  return <i ref={keep} className="film-health" />;
};

type RowProps = NumbersProps & {
  name: string;
  team?: Team;
  title: string;
  /** The key that does the same */
  shortcut: string;
  onChoose: () => void;
};

/** One that can be followed. The one that is has its numbers under it. */
const Row: FC<RowProps> = ({
  numbers,
  who,
  name,
  team,
  title,
  shortcut,
  onChoose,
}) => {
  const isFollowed = useFlightReplay((state) => state.followed === who);
  const hasNumbers = useFilmOptions((state) => state.hasNumbers);
  const row = useRef<HTMLLIElement>(null);

  useEffect(() => {
    // Where the list is longer than a small screen has room for
    if (isFollowed) row.current?.scrollIntoView({ block: "nearest" });
  }, [isFollowed]);

  return (
    <li ref={row} data-team={team}>
      <button
        type="button"
        title={`${title} (${shortcut})`}
        aria-pressed={isFollowed}
        onMouseDown={keepFocus}
        onClick={onChoose}
      >
        <b>{name}</b>
        <kbd>{shortcut}</kbd>
        {who !== "missile" && <Health numbers={numbers} who={who} />}
      </button>
      {isFollowed && hasNumbers && <Numbers numbers={numbers} who={who} />}
    </li>
  );
};

type JetRowProps = {
  film: FlightReplay;
  numbers: FilmNumbers;
  jet: FilmedJet;
  place: number;
};

const JetRow: FC<JetRowProps> = ({ film, numbers, jet, place }) => {
  const { who, callsign, team } = jet;
  const follow = useCallback(() => film.follow(who), [film, who]);

  return (
    <Row
      numbers={numbers}
      who={who}
      name={callsign}
      team={team}
      title={team === "own" ? "Follow your jet" : `Follow ${callsign}`}
      shortcut={`${place}`}
      onChoose={follow}
    />
  );
};

/** Who and what can be followed, and how the one that is flies just now. */
export const FilmJets = memo<{ film: FlightReplay; flight: OpenFlight }>(
  ({ film, flight: { jets, hasMissiles } }) => {
    const numbers = useInstance(() => new FilmNumbers(), []);
    const followMissile = useCallback(() => film.followNextMissile(), [film]);

    useOverlay(film, numbers);

    return (
      <ul className="film-jets glass-sheet" aria-label="What to follow">
        {jets.map((jet, index) => (
          <JetRow
            key={jet.who}
            film={film}
            numbers={numbers}
            jet={jet}
            place={index + 1}
          />
        ))}
        {hasMissiles && (
          <Row
            numbers={numbers}
            who="missile"
            name="Missile"
            title="Follow a missile, or go to the next launch"
            shortcut="M"
            onChoose={followMissile}
          />
        )}
      </ul>
    );
  },
);

FilmJets.displayName = "FilmJets";
