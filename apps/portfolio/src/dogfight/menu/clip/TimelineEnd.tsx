import { type FC, type KeyboardEvent, useCallback } from "react";
import { usePull } from "./usePull";
import { useEditor } from "./useEditor";

type EndProps = {
  side: "start" | "end";
  label: string;
  /** In seconds of the clip */
  value: number;
  /** @param seconds By how much it is pulled, from where it was at first */
  onPull: (seconds: number, isStart: boolean) => void;
  onDone: (isStart: boolean) => void;
};

const KEY_SECONDS: ReadonlyMap<string, number> = new Map([
  ["ArrowLeft", -0.1],
  ["ArrowRight", 0.1],
]);

/** One end of what is selected on the timeline, for a hand to pull. */
export const TimelineEnd: FC<EndProps> = ({
  side,
  label,
  value,
  onPull,
  onDone,
}) => {
  const isStart = side === "start";
  const pull = useCallback(
    (pixels: number) => onPull(pixels / useEditor.getState().pixels, isStart),
    [onPull, isStart],
  );
  const done = useCallback(() => onDone(isStart), [onDone, isStart]);
  const press = useCallback(
    (event: KeyboardEvent) => {
      const adds = KEY_SECONDS.get(event.key);

      if (adds === undefined) return;

      event.stopPropagation();
      onPull(adds, isStart);
      onDone(isStart);
    },
    [onPull, onDone, isStart],
  );
  const hand = usePull({ onPull: pull, onDone: done });

  return (
    <span
      role="slider"
      tabIndex={0}
      className="line-end"
      data-side={side}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={60}
      aria-valuenow={Number(value.toFixed(1))}
      onKeyDown={press}
      {...hand}
    />
  );
};
