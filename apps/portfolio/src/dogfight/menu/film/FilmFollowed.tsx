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
import { describeMissile, nameMissile, NUMBER_WORDS } from "./filmWords";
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

const MissileChoice: FC<FollowedProps & { id: number }> = ({
  film,
  flight,
  id,
}) => {
  const isChosen = useFlightReplay(({ missile }) => missile === id);
  const choose = useCallback(() => {
    film.followMissile(id);
    closeSheet();
  }, [film, id]);

  return (
    <li data-team={film.teamOfMissile(id)}>
      <FilmChoice
        name={nameMissile(id, flight)}
        says={describeMissile(id, flight)}
        isChosen={isChosen}
        onChoose={choose}
        mark={MARK}
      />
    </li>
  );
};

/** While none is in the air, there is the next one to go to. */
const NextMissile: FC<{ film: FlightReplay }> = ({ film }) => {
  const choose = useCallback(() => {
    film.followNextMissile();
    closeSheet();
  }, [film]);

  return (
    <li>
      <FilmChoice
        name="Next missile"
        says="Goes to its launch"
        isChosen={false}
        onChoose={choose}
        mark={MARK}
      />
    </li>
  );
};

/** Each missile that is in the air, for as long as it is. */
const Missiles: FC<FollowedProps> = ({ film, flight }) => {
  const airborne = useFlightReplay((state) => state.airborne);

  if (airborne.length === 0) return <NextMissile film={film} />;

  return airborne.map((id) => (
    <MissileChoice key={id} film={film} flight={flight} id={id} />
  ));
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
export const FilmFollowed: FC<FollowedProps> = ({ film, flight }) => {
  const { jets, hasMissiles } = flight;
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
        {hasMissiles && <Missiles film={film} flight={flight} />}
      </ul>
    </Picker>
  );
};
