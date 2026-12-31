import {
  type FC,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
} from "react";
import { trimmed } from "../../clips/clipEdit";
import { useClipStyle } from "../../clips/useClipStyle";
import type { Span } from "../../replay/slowMotion";
import { describeLength } from "../flightWords";
import { type EditProps, playAnew, showMoment } from "./editing";
import { secondsUnder } from "./stripPlace";

type EndProps = EditProps & {
  end: "fromSeconds" | "untilSeconds";
  strip: Span;
  bar: RefObject<HTMLDivElement | null>;
  /** The strip that is to stay under the hand, or null once it lets go */
  onHold: (strip: Span | null) => void;
};

const KEY_SECONDS: ReadonlyMap<string, number> = new Map([
  ["ArrowLeft", -0.1],
  ["ArrowRight", 0.1],
]);

/** Has a hand pull it, and the clip be shown anew once it lets go. */
const usePull = (
  { film, strip, bar, onHold }: EndProps,
  trim: (seconds: number) => void,
) => {
  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      onHold(strip);
    },
    [onHold, strip],
  );
  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const { currentTarget, pointerId, clientX } = event;

      event.stopPropagation();
      if (!currentTarget.hasPointerCapture(pointerId)) return;

      const { from, until } = strip;
      const wanted = secondsUnder(bar.current!, clientX, strip);

      trim(Math.min(Math.max(wanted, from), until));
    },
    [bar, strip, trim],
  );
  const letGo = useCallback(() => {
    onHold(null);
    playAnew(film);
  }, [film, onHold]);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: letGo,
    onPointerCancel: letGo,
  };
};

/** One end of the clip, for a hand to pull. The picture shows what is there. */
export const ClipEnd: FC<EndProps> = (props) => {
  const { film, clips, edit, end } = props;
  const motion = useClipStyle((state) => state.motion);
  const { lastSeconds } = film;
  const seconds = edit[end];
  const trim = useCallback(
    (wanted: number) => {
      clips.change(trimmed(edit, end, wanted, { lastSeconds, motion }));
      showMoment(film, wanted);
    },
    [film, clips, edit, end, lastSeconds, motion],
  );
  const pull = usePull(props, trim);
  const press = useCallback(
    (event: KeyboardEvent) => {
      const adds = KEY_SECONDS.get(event.key);

      if (adds === undefined) return;

      event.stopPropagation();
      trim(seconds + adds);
    },
    [seconds, trim],
  );

  return (
    <span
      role="slider"
      tabIndex={0}
      className="cut-end"
      data-end={end}
      aria-label={
        end === "fromSeconds" ? "Start of the clip" : "End of the clip"
      }
      aria-valuemin={0}
      aria-valuemax={lastSeconds}
      aria-valuenow={seconds}
      aria-valuetext={describeLength(seconds)}
      {...pull}
      onKeyDown={press}
    />
  );
};
