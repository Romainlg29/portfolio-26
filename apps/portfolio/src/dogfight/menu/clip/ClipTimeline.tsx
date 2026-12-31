import {
  type CSSProperties,
  type FC,
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import { elapsedIn, lengthOf, startOf } from "../../clips/clipEdit";
import type { FlightReplay, Overlay } from "../../replay/FlightReplay";
import { useOverlay } from "../film/useOverlay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { ClipClock } from "./ClipClock";
import { ClipKey } from "./ClipKey";
import type { EditProps } from "./editing";
import { tilesOf, TimelinePart } from "./TimelinePart";
import { TimelineScroll } from "./TimelineScroll";
import { ROW_PIXELS, rowsOf, TimelineText } from "./TimelineText";
import { letGoOfText, useEditor } from "./useEditor";

/** Once nothing was changed for so long, the strip gets its pictures. */
const SETTLES_MILLISECONDS = 350;
/** Between two numbers of the ruler there are at least so many. */
const LEAST_APART_PIXELS = 56;
/** Lines from one number to the next. */
const TICKS = 5;
const STEPS = [1, 2, 5, 10, 15, 30];

const At: FC<{ pixels: number; className: string; children?: string }> = ({
  pixels,
  className,
  children,
}) => {
  const style = useMemo(() => ({ left: pixels }), [pixels]);

  return (
    <i className={className} style={style}>
      {children}
    </i>
  );
};

const Ruler: FC<{ seconds: number; pixels: number }> = ({
  seconds,
  pixels,
}) => {
  const step =
    STEPS.find((one) => one * pixels >= LEAST_APART_PIXELS) ?? STEPS.at(-1)!;
  const count = Math.floor(seconds / step) + 1;
  const style = useMemo(
    () => ({ "--tick": `${(step * pixels) / TICKS}px` }) as CSSProperties,
    [step, pixels],
  );

  return (
    <div className="line-ruler" style={style} aria-hidden>
      {Array.from({ length: count }, (_none, i) => (
        <At key={i} className="line-second" pixels={i * step * pixels}>
          {`${i * step}s`}
        </At>
      ))}
    </div>
  );
};

/** Each loss that is seen, over the part that shows it. */
const Kills: FC<Pick<EditProps, "edit">> = ({ edit }) => {
  const pixels = useEditor((state) => state.pixels);
  const { parts, kills } = edit;

  return parts.map((part, place) =>
    kills
      .filter((kill) => kill >= part.fromSeconds && kill < part.untilSeconds)
      .map((kill) => {
        const at = startOf(edit, place) + elapsedIn(part, kill, kills);

        return (
          <At
            key={`${part.id} ${kill}`}
            className="line-kill"
            pixels={at * pixels}
          />
        );
      }),
  );
};

/** Has the strip be filled with what is seen in each part. */
const useThumbs = ({ clips, edit }: EditProps): void => {
  const pixels = useEditor((state) => state.pixels);
  const isHeld = useEditor((state) => state.isHeld);

  useEffect(() => {
    if (isHeld) return;

    const { shape } = edit.format;
    const waiting = setTimeout(
      () =>
        clips.preview.scan(
          edit.parts.flatMap((part) =>
            tilesOf(part, edit, pixels).map((seconds) => ({
              view: part,
              seconds,
              shape,
            })),
          ),
        ),
      SETTLES_MILLISECONDS,
    );

    return () => clearTimeout(waiting);
  }, [clips, edit, pixels, isHeld]);
};

/** Has the timeline go with the clip, and the clip with a hand on the timeline. */
const useScroll = (film: FlightReplay, clips: ClipStudio) => {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const scroll = useRef<TimelineScroll>(null);
  const overlay = useMemo<Overlay>(
    () => ({ show: () => scroll.current?.show() }),
    [],
  );
  const shift = useCallback(
    (moved: number) => scroll.current?.shift(moved),
    [],
  );

  useOverlay(film, overlay);
  useEffect(() => {
    scroll.current = new TimelineScroll(
      clips.preview,
      box.current!,
      line.current!,
    );

    return scroll.current.connect();
  }, [clips]);

  return { box, line, shift };
};

/** Beside the strip, as on a phone. */
const PlayKey: FC<Pick<EditProps, "clips">> = ({ clips }) => {
  const isPlaying = useFlightReplay((state) => state.isPlaying);
  const toggle = useCallback(() => clips.preview.togglePlay(), [clips]);

  return (
    <div className="line-play">
      <ClipKey
        kind="bare"
        icon={isPlaying ? "pause" : "play"}
        title={isPlaying ? "Pause" : "Play"}
        onPress={toggle}
      />
    </div>
  );
};

/** The clip from its start to its end, which moves under a playhead that stays. */
export const ClipTimeline: FC<EditProps> = (props) => {
  const { film, clips, edit } = props;
  const pixels = useEditor((state) => state.pixels);
  const { box, line, shift } = useScroll(film, clips);
  const letGo = useCallback(({ target, currentTarget }: MouseEvent) => {
    const isBeside = !(target instanceof Element && target.closest("button"));

    if (isBeside && currentTarget.contains(target as Node)) letGoOfText();
  }, []);
  const seconds = lengthOf(edit);
  const texts = rowsOf(edit);
  const rows = Math.max(1, ...texts.map(({ row }) => row + 1));
  const width = seconds * pixels;
  const wide = useMemo(() => ({ width }), [width]);
  const high = useMemo(() => ({ height: rows * ROW_PIXELS }), [rows]);

  useThumbs(props);

  return (
    <div className="line">
      {/* The parts in it are buttons, and the keys go through the clip */}
      <div ref={box} className="line-box" role="presentation" onClick={letGo}>
        <div className="line-room">
          <div ref={line} className="line-all" style={wide}>
            <Ruler seconds={seconds} pixels={pixels} />
            <div className="line-parts">
              {edit.parts.map((part, place) => (
                <TimelinePart
                  key={part.id}
                  {...props}
                  part={part}
                  place={place}
                  onShift={shift}
                />
              ))}
              <Kills edit={edit} />
            </div>
            <div className="line-texts" style={high}>
              {texts.map((one) => (
                <TimelineText
                  key={one.text.id}
                  clips={clips}
                  edit={edit}
                  {...one}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <b className="line-head" aria-hidden />
      <ClipClock film={film} clips={clips} />
      <PlayKey clips={clips} />
    </div>
  );
};
