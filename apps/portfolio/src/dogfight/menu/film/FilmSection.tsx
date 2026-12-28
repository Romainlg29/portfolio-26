import {
  type FC,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useLayoutEffect,
  useRef,
} from "react";
import type { FlightReplay } from "../../replay/FlightReplay";
import { type Section, useFlightReplay } from "../../replay/useFlightReplay";
import { describeLength } from "../flightWords";
import { markSection } from "./moments";

type EndProps = {
  film: FlightReplay;
  end: keyof Section;
  section: Section;
};

const KEY_SECONDS: ReadonlyMap<string, number> = new Map([
  ["ArrowLeft", -0.5],
  ["ArrowRight", 0.5],
]);

/** One end of the part that repeats, for a hand to pull. */
const End: FC<EndProps> = ({ film, end, section }) => {
  const seconds = section[end];
  const { endSeconds } = film;
  const take = useCallback((event: PointerEvent<HTMLElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);
  const pull = useCallback(
    ({ currentTarget, pointerId, clientX }: PointerEvent<HTMLElement>) => {
      if (!currentTarget.hasPointerCapture(pointerId)) return;

      const bar = currentTarget.closest(".film-track")!.getBoundingClientRect();

      markSection(film, end, ((clientX - bar.left) / bar.width) * endSeconds);
    },
    [film, end, endSeconds],
  );
  const press = useCallback(
    (event: KeyboardEvent) => {
      const adds = KEY_SECONDS.get(event.key);

      if (adds !== undefined) markSection(film, end, seconds + adds);
    },
    [film, end, seconds],
  );

  return (
    <span
      role="slider"
      tabIndex={0}
      className="film-end"
      data-end={end}
      aria-label={
        end === "fromSeconds" ? "Start of the loop" : "End of the loop"
      }
      aria-valuemin={0}
      aria-valuemax={endSeconds}
      aria-valuenow={seconds}
      aria-valuetext={describeLength(seconds)}
      onPointerDown={take}
      onPointerMove={pull}
      onKeyDown={press}
    />
  );
};

/** The part of the flight that is shown over and over. */
export const FilmSection: FC<{ film: FlightReplay }> = ({ film }) => {
  const section = useFlightReplay((state) => state.section);
  const band = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!band.current || !section) return;

    const { style } = band.current;
    const { fromSeconds, untilSeconds } = section;
    const { endSeconds } = film;

    style.left = `${(fromSeconds / endSeconds) * 100}%`;
    style.right = `${(1 - untilSeconds / endSeconds) * 100}%`;
  }, [film, section]);

  if (!section) return null;

  return (
    <div ref={band} className="film-section">
      <End film={film} end="fromSeconds" section={section} />
      <End film={film} end="untilSeconds" section={section} />
    </div>
  );
};
