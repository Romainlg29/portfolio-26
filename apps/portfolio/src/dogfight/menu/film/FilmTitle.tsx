import { useInstance } from "@aeronautic/core/react";
import type { FC } from "react";
import { FilmNumbers } from "../../replay/FilmNumbers";
import type { FlightReplay } from "../../replay/FlightReplay";
import { useFilmOptions } from "../../replay/useFilmOptions";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { describeFlight } from "../flightWords";
import { keepFocus } from "../keepFocus";
import { nameMissile } from "./filmWords";
import { FilmIcon } from "./FilmIcon";
import { toggleSheet, useFilmPanel } from "./useFilmPanel";
import { useOverlay } from "./useOverlay";
import { WrittenNumber } from "./WrittenNumber";

type TitleProps = { film: FlightReplay; flight: OpenFlight };

const Numbers: FC<{ film: FlightReplay }> = ({ film }) => {
  const numbers = useInstance(() => new FilmNumbers(), []);
  const followed = useFlightReplay((state) => state.followed);

  useOverlay(film, numbers);

  return (
    <p className="film-now">
      <WrittenNumber numbers={numbers} name={`${followed}-speed`} />
      <WrittenNumber numbers={numbers} name={`${followed}-height`} />
    </p>
  );
};

const toggleFollowed = (): void => toggleSheet("followed");

/** What flight it is, and who is followed in it: a press chooses another. */
export const FilmTitle: FC<TitleProps> = ({ film, flight }) => {
  const { jets, opponent, pilot } = flight;
  const missile = useFlightReplay((state) => state.missile);
  const followed = useFlightReplay((state) => state.followed);
  const hasNumbers = useFilmOptions((state) => state.hasNumbers);
  const isOpen = useFilmPanel((state) => state.sheet === "followed");
  const name =
    jets.find(({ who }) => who === followed)?.callsign ??
    nameMissile(missile, flight);

  return (
    <div className="film-title">
      <div>
        <h1>{describeFlight(opponent, pilot)}</h1>
        <button
          type="button"
          title="Follow another"
          aria-label={`Follows ${name.replace(/^You/u, "you")}. Follow another`}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onMouseDown={keepFocus}
          onClick={toggleFollowed}
        >
          <b>{name}</b>
          <FilmIcon name="choose" />
        </button>
      </div>
      {hasNumbers && <Numbers film={film} />}
    </div>
  );
};
