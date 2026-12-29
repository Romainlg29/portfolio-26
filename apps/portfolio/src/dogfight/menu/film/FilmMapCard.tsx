import {
  type FC,
  type MouseEvent,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { FilmMap } from "../../replay/FilmMap";
import type { FlightReplay } from "../../replay/FlightReplay";
import type { OpenFlight } from "../../replay/useFlightReplay";
import { keepFocus } from "../keepFocus";

/** The flight from above. A press on a jet follows it, as its name does. */
export const FilmMapCard: FC<{ film: FlightReplay; flight: OpenFlight }> = ({
  film,
  flight,
}) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<FilmMap | null>(null);

  // Each flight has its own land under it
  useEffect(() => {
    const drawn = new FilmMap(canvas.current!, film.groundHeight);

    map.current = drawn;
    film.overlays.add(drawn);

    return () => void film.overlays.delete(drawn);
  }, [film, flight]);

  const choose = useCallback(
    ({ nativeEvent: { offsetX, offsetY } }: MouseEvent) => {
      const jet = map.current?.jetAt(offsetX, offsetY, film);

      if (jet) film.follow(jet.who);
    },
    [film],
  );

  return (
    // The list of jets does the same for who does not see it
    <button
      type="button"
      className="film-map glass-sheet"
      tabIndex={-1}
      aria-hidden
      onMouseDown={keepFocus}
      onClick={choose}
    >
      <canvas ref={canvas} />
    </button>
  );
};
