import {
  type FC,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { type ClipEdit, partsOf } from "../../clips/clipEdit";
import type { Overlay } from "../../replay/FlightReplay";
import type { Span } from "../../replay/slowMotion";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FilmKey } from "../film/FilmKey";
import { useOverlay } from "../film/useOverlay";
import { ClipEnd } from "./ClipEnd";
import { type EditProps, showMoment, stripOf, togglePlay } from "./editing";
import { placeOf, pointOf, secondsUnder, shareOf } from "./stripPlace";

/** Its parts, one for each view, and the kills that are in it. */
const Marks: FC<{ edit: ClipEdit; strip: Span; seconds: number }> = ({
  edit,
  strip,
  seconds,
}) => {
  const parts = partsOf(edit);
  const kills = edit.kills.filter(
    (kill) => kill >= strip.from && kill <= strip.until,
  );

  return (
    <>
      {parts.map(({ from, until }) => (
        <i
          key={from}
          className="cut-part"
          data-on={
            (parts.length > 1 && seconds >= from && seconds < until) ||
            undefined
          }
          style={placeOf(from, until, strip)}
        />
      ))}
      {kills.map((kill) => (
        <i key={kill} className="cut-kill" style={pointOf(kill, strip)} />
      ))}
    </>
  );
};

/** The part of the flight round the clip: its ends are pulled, and a drag looks through it. */
export const ClipStrip: FC<EditProps> = ({ film, clips, edit }) => {
  const [held, setHeld] = useState<Span | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const isPlaying = useFlightReplay((state) => state.isPlaying);
  const seconds = useFlightReplay((state) => state.seconds);
  const { lastSeconds } = film;
  const strip = useMemo(
    () => held ?? stripOf(edit, lastSeconds),
    [held, edit, lastSeconds],
  );
  const overlay = useMemo<Overlay>(
    () => ({
      show: (_camera, shown) => {
        if (head.current) {
          head.current.style.left = `${shareOf(shown.seconds, strip)}%`;
        }
      },
    }),
    [strip],
  );
  const look = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const { currentTarget, pointerId, clientX, type } = event;

      if (type === "pointerdown") currentTarget.setPointerCapture(pointerId);
      if (!currentTarget.hasPointerCapture(pointerId)) return;

      showMoment(film, secondsUnder(currentTarget, clientX, strip));
    },
    [film, strip],
  );
  const toggle = useCallback(() => togglePlay(film), [film]);
  const ends = { film, clips, edit, strip, bar, onHold: setHeld };

  useOverlay(film, overlay);

  return (
    <div className="cut-strip">
      <FilmKey
        icon={isPlaying ? "pause" : "play"}
        title={isPlaying ? "Pause" : "Play"}
        shortcut="Space"
        onPress={toggle}
      />
      <div
        ref={bar}
        className="cut-bar"
        onPointerDown={look}
        onPointerMove={look}
      >
        <Marks edit={edit} strip={strip} seconds={seconds} />
        <div
          className="cut-kept"
          style={placeOf(edit.fromSeconds, edit.untilSeconds, strip)}
        >
          <ClipEnd {...ends} end="fromSeconds" />
          <ClipEnd {...ends} end="untilSeconds" />
        </div>
        <b ref={head} className="cut-head" />
      </div>
    </div>
  );
};
