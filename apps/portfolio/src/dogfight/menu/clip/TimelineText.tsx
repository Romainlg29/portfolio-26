import { type FC, useCallback, useMemo, useRef } from "react";
import type { ClipEdit } from "../../clips/clipEdit";
import {
  type ClipText,
  moveText,
  SHORTEST_TEXT_SECONDS,
  spanOf,
  withText,
} from "../../clips/clipTexts";
import type { ClipStudio } from "../../clips/ClipStudio";
import type { Span } from "../../replay/slowMotion";
import { pause, selectText } from "./editing";
import { TimelineEnd } from "./TimelineEnd";
import { useEditor } from "./useEditor";
import { usePull } from "./usePull";

type TextProps = {
  clips: ClipStudio;
  edit: ClipEdit;
  text: ClipText;
  span: Span;
  /** Which of the rows it is in, for two at a time not to be one on the other */
  row: number;
};

export const ROW_PIXELS = 30;

/** Has words be moved along the clip, or be there for longer. */
const useTextPull = (
  clips: ClipStudio,
  edit: ClipEdit,
  id: number,
  span: Span,
) => {
  const before = useRef<{ edit: ClipEdit; span: Span }>(null);
  const move = useCallback(
    (moved: number) => {
      before.current ??= { edit, span };

      const { pixels: ratio } = useEditor.getState();
      const { edit: first, span: held } = before.current;

      pause();
      useEditor.setState({ selected: { type: "text", id } });
      clips.change(
        moveText(first, id, held.from + moved / ratio),
        `move ${id}`,
      );
    },
    [clips, edit, span, id],
  );
  const pull = useCallback(
    (seconds: number, isStart: boolean) => {
      before.current ??= { edit, span };

      const { edit: first, span: held } = before.current;
      const long = held.until - held.from;
      const start = Math.max(held.from + seconds, 0);

      pause();
      if (isStart) {
        const wanted = Math.min(start, held.until - SHORTEST_TEXT_SECONDS);
        const next = moveText(first, id, wanted);

        clips.change(
          withText(next, id, { length: held.until - wanted }),
          `move ${id}`,
        );

        return;
      }

      clips.change(
        withText(first, id, {
          length: Math.max(long + seconds, SHORTEST_TEXT_SECONDS),
        }),
        `move ${id}`,
      );
    },
    [clips, edit, span, id],
  );
  const done = useCallback(() => {
    before.current = null;
    clips.settle();
  }, [clips]);

  return { move, pull, done };
};

/** Both of their ends, once they are selected. */
const TextEnds: FC<
  { span: Span } & Pick<ReturnType<typeof useTextPull>, "pull" | "done">
> = ({ span: { from, until }, pull, done }) => (
  <>
    <TimelineEnd
      side="start"
      label="Start of the text"
      value={from}
      onPull={pull}
      onDone={done}
    />
    <TimelineEnd
      side="end"
      label="End of the text"
      value={until}
      onPull={pull}
      onDone={done}
    />
  </>
);

/** Words on the timeline: held by the middle they move, by an end they are longer. */
export const TimelineText: FC<TextProps> = ({
  clips,
  edit,
  text,
  span,
  row,
}) => {
  const { id, words } = text;
  const pixels = useEditor((state) => state.pixels);
  const isSelected = useEditor(
    ({ selected }) => selected?.type === "text" && selected.id === id,
  );
  const { from, until } = span;
  const style = useMemo(
    () => ({
      left: from * pixels,
      width: (until - from) * pixels,
      top: row * ROW_PIXELS,
    }),
    [from, until, pixels, row],
  );
  const { move, pull, done } = useTextPull(clips, edit, id, span);
  const press = useCallback(() => {
    const { elapsed } = clips.preview;

    if (elapsed < from || elapsed >= until) {
      // Once all of it has come in
      clips.preview.goTo(Math.min(from + 0.5, (from + until) / 2));
    }
    selectText(text);
  }, [clips, text, from, until]);
  const hand = usePull({
    onPull: move,
    onDone: done,
    onPress: press,
    isTaken: isSelected,
  });

  return (
    <div className="line-text" data-on={isSelected || undefined} style={style}>
      <button type="button" aria-pressed={isSelected} {...hand}>
        {words === "" ? "Text" : words}
      </button>
      {isSelected && <TextEnds span={span} pull={pull} done={done} />}
    </div>
  );
};

type Placed = { text: ClipText; span: Span; row: number };

/** Puts each of them in the first row that has room for it. */
export const rowsOf = (edit: ClipEdit): readonly Placed[] => {
  const ends: number[] = [];

  return edit.texts
    .flatMap((text) => {
      const span = spanOf(edit, text);

      return span ? [{ text, span }] : [];
    })
    .toSorted((one, other) => one.span.from - other.span.from)
    .map(({ text, span }) => {
      const free = ends.findIndex((end) => end <= span.from);
      const row = free === -1 ? ends.length : free;

      ends[row] = span.until;

      return { text, span, row };
    });
};
