import { useInstance } from "@aeronautic/core/react";
import { type FC, useCallback } from "react";
import { Picker } from "@/shell/Picker";
import { FilmNumbers, NUMBERS } from "../../replay/FilmNumbers";
import type { FlightReplay } from "../../replay/FlightReplay";
import type { FilmedJet } from "../../replay/roster";
import {
  type Followed,
  type OpenFlight,
  useFlightReplay,
} from "../../replay/useFlightReplay";
import { FilmChoice } from "./FilmChoice";
import { NUMBER_WORDS } from "./filmWords";
import { closeSheet, useFilmPanel } from "./useFilmPanel";
import { useOverlay } from "./useOverlay";
import { WrittenNumber } from "./WrittenNumber";

const MARK = <i className="film-mark" />;

type FollowedProps = { film: FlightReplay; flight: OpenFlight };

const JetChoice: FC<{ film: FlightReplay; jet: FilmedJet }> = ({
  film,
  jet: { who, callsign, team },
}) => {
  const isChosen = useFlightReplay((state) => state.followed === who);
  const choose = useCallback(() => {
    film.follow(who);
    closeSheet();
  }, [film, who]);

  return (
    <li data-team={team}>
      <FilmChoice
        name={callsign}
        isChosen={isChosen}
        onChoose={choose}
        mark={MARK}
      />
    </li>
  );
};

const MissileChoice: FC<{ film: FlightReplay }> = ({ film }) => {
  const isChosen = useFlightReplay((state) => state.followed === "missile");
  const choose = useCallback(() => {
    film.followNextMissile();
    closeSheet();
  }, [film]);

  return (
    <li>
      <FilmChoice
        name="Missile"
        says={isChosen ? "Again for the next launch" : undefined}
        isChosen={isChosen}
        onChoose={choose}
        mark={MARK}
      />
    </li>
  );
};

/** How the one that is followed flies just now, all of it. */
const Numbers: FC<{ film: FlightReplay }> = ({ film }) => {
  const numbers = useInstance(() => new FilmNumbers(), []);
  const followed: Followed = useFlightReplay((state) => state.followed);

  useOverlay(film, numbers);

  return (
    <dl className="film-numbers">
      {NUMBERS.map((name) => (
        <div key={name}>
          <dt>{NUMBER_WORDS[name]}</dt>
          <dd>
            <WrittenNumber numbers={numbers} name={`${followed}-${name}`} />
          </dd>
        </div>
      ))}
    </dl>
  );
};

/** Who and what can be followed. */
export const FilmFollowed: FC<FollowedProps> = ({
  film,
  flight: { jets, hasMissiles },
}) => {
  const isOpen = useFilmPanel((state) => state.sheet === "followed");

  return (
    <Picker
      className="film-sheet"
      isOpen={isOpen}
      title="Follow"
      onClose={closeSheet}
    >
      {isOpen && <Numbers film={film} />}
      <ul className="film-list">
        {jets.map((jet) => (
          <JetChoice key={jet.who} film={film} jet={jet} />
        ))}
        {hasMissiles && <MissileChoice film={film} />}
      </ul>
    </Picker>
  );
};
