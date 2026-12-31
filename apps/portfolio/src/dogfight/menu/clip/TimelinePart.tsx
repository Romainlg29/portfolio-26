import {
  type CSSProperties,
  type FC,
  useCallback,
  useMemo,
  useRef,
} from "react";
import {
  type ClipEdit,
  type ClipPart,
  lengthOfPart,
  pulledTo,
  secondsIn,
  startOf,
  trimmed,
} from "../../clips/clipEdit";
import { aspectOf } from "../../clips/ClipThumbs";
import { useClip } from "../../clips/useClip";
import { SHOT_WORDS } from "../film/filmWords";
import { type EditProps, pause } from "./editing";
import { SPEED_WORDS } from "./SpeedPanel";
import { TimelineEnd } from "./TimelineEnd";
import { select, useEditor } from "./useEditor";

type PartProps = EditProps & {
  part: ClipPart;
  place: number;
  /** Has the timeline be further to the right while its start is pulled */
  onShift: (pixels: number) => void;
};

/** As high as the strip is, in pixels. */
export const STRIP_PIXELS = 52;

/** The moments that have a picture on the strip, each at the middle of its own. */
export const tilesOf = (
  part: ClipPart,
  { kills, format }: ClipEdit,
  pixels: number,
): readonly number[] => {
  const wide = STRIP_PIXELS * aspectOf(format.shape);
  const length = lengthOfPart(part, kills);
  const count = Math.max(Math.ceil((length * pixels) / wide), 1);

  return Array.from({ length: count }, (_none, i) =>
    secondsIn(part, ((i + 0.5) * wide) / pixels, kills),
  );
};

/** What is seen in it, picture by picture. */
const Strip: FC<Omit<PartProps, "onShift" | "place" | "film">> = ({
  clips,
  edit,
  part,
}) => {
  const { thumbs } = clips.preview;
  const pixels = useEditor((state) => state.pixels);
  const last = useRef<string | null>(null);
  const { shape } = edit.format;

  // Drawn anew with each that is taken
  thumbs.use((state) => state.count);

  return (
    <span className="line-strip" aria-hidden>
      {tilesOf(part, edit, pixels).map((seconds) => {
        const found = thumbs.find({ view: part, seconds, shape });

        // Until there is one from a new view, that of the last one stays
        last.current = found ?? last.current;

        return (
          <Tile key={seconds} address={last.current} shape={aspectOf(shape)} />
        );
      })}
    </span>
  );
};

const Tile: FC<{ address: string | null; shape: number }> = ({
  address,
  shape,
}) => {
  const style = useMemo<CSSProperties>(
    () => ({
      width: STRIP_PIXELS * shape,
      ...(address === null ? {} : { backgroundImage: `url("${address}")` }),
    }),
    [address, shape],
  );

  return <i style={style} />;
};

/** Has a hand trim it. What it is cut to is seen in the picture. */
const usePartPull = ({ film, clips, edit, place, onShift }: PartProps) => {
  const before = useRef<ClipEdit>(null);
  const pull = useCallback(
    (seconds: number, isStart: boolean) => {
      before.current ??= edit;

      const from = before.current;
      const held = from.parts[place]!;
      const { lastSeconds } = film;
      const end = isStart ? "fromSeconds" : "untilSeconds";
      const next = trimmed(
        from,
        place,
        {
          end,
          seconds: pulledTo(held, end, seconds, {
            kills: from.kills,
            lastSeconds,
          }),
        },
        lastSeconds,
      );
      const pulled = next.parts[place]!;
      const { pixels } = useEditor.getState();
      const shorter =
        lengthOfPart(held, from.kills) - lengthOfPart(pulled, from.kills);

      pause();
      clips.change(next, `trim ${held.id}`);
      clips.preview.jump(place, pulled[end]);
      // The other end stays where it is, and this one under the finger
      if (isStart) onShift(shorter * pixels);
    },
    [film, clips, edit, place, onShift],
  );
  const done = useCallback(
    (isStart: boolean) => {
      const now = useClip.getState().edit?.parts[place];

      before.current = null;
      clips.settle();
      if (now) {
        clips.preview.jump(place, isStart ? now.fromSeconds : now.untilSeconds);
      }
    },
    [clips, place],
  );

  return { pull, done };
};

/** Both of its ends, once it is selected. */
const Ends: FC<PartProps> = (props) => {
  const { edit, part, place } = props;
  const { pull, done } = usePartPull(props);
  const start = startOf(edit, place);

  return (
    <>
      <TimelineEnd
        side="start"
        label="Start of this part"
        value={start}
        onPull={pull}
        onDone={done}
      />
      <TimelineEnd
        side="end"
        label="End of this part"
        value={start + lengthOfPart(part, edit.kills)}
        onPull={pull}
        onDone={done}
      />
    </>
  );
};

/** Which camera it has, and what else is to be known of it. */
const Tags: FC<{ part: ClipPart; length: number | null }> = ({
  part: { shot, speed },
  length,
}) => (
  <span className="line-tags" aria-hidden>
    <b>{SHOT_WORDS[shot].name}</b>
    {speed !== "kills" && speed !== 1 && <b>{SPEED_WORDS.get(speed)}</b>}
    {length !== null && <b>{length.toFixed(1)} s</b>}
  </span>
);

/** One part of the clip on the timeline. A press takes hold of it. */
export const TimelinePart: FC<PartProps> = (props) => {
  const { film, clips, edit, part, place } = props;
  const pixels = useEditor((state) => state.pixels);
  const isSeen = useClip((state) => state.place === place);
  const isSelected = useEditor(
    ({ selected }) => selected?.type === "part" && isSeen,
  );
  const length = lengthOfPart(part, edit.kills);
  const width = length * pixels;
  const style = useMemo(() => ({ width }), [width]);
  const choose = useCallback(() => {
    if (isSelected) {
      select(null);

      return;
    }

    pause();
    if (!isSeen) clips.preview.jump(place, part.fromSeconds);
    select({ type: "part" });
  }, [clips, isSeen, isSelected, part, place]);

  return (
    <div className="line-part" data-on={isSelected || undefined} style={style}>
      <button
        type="button"
        className="line-hold"
        aria-pressed={isSelected}
        aria-label={`Part ${place + 1}, ${SHOT_WORDS[part.shot].name}, ${length.toFixed(1)} seconds`}
        onClick={choose}
      >
        <Strip clips={clips} edit={edit} part={part} />
        <Tags part={part} length={isSelected ? length : null} />
      </button>
      {isSelected && <Ends {...props} film={film} />}
    </div>
  );
};
