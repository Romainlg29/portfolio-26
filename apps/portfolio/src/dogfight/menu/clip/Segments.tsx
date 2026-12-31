import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useMemo,
} from "react";
import { keepFocus } from "../keepFocus";

export type Choice<Value> = { value: Value; words: ReactNode; title?: string };

type SegmentProps<Value> = Choice<Value> & {
  isChosen: boolean;
  onChoose: (value: Value) => void;
};

const Segment = <Value,>({
  value,
  words,
  title,
  isChosen,
  onChoose,
}: SegmentProps<Value>): ReactNode => {
  const choose = useCallback(() => onChoose(value), [onChoose, value]);

  return (
    <button
      type="button"
      title={title}
      aria-pressed={isChosen}
      onMouseDown={keepFocus}
      onClick={choose}
    >
      {words}
    </button>
  );
};

type SegmentsProps<Value> = {
  name: string;
  choices: readonly Choice<Value>[];
  chosen: Value;
  onChoose: (value: Value) => void;
};

/** A few things of which one is chosen. What marks it slides over to another. */
export const Segments = <Value extends string | number | boolean>({
  name,
  choices,
  chosen,
  onChoose,
}: SegmentsProps<Value>): ReactNode => {
  const at = choices.findIndex(({ value }) => value === chosen);
  const style = useMemo(
    () => ({ "--at": at, "--count": choices.length }) as CSSProperties,
    [at, choices.length],
  );

  return (
    <div className="cut-segments" role="group" aria-label={name} style={style}>
      {choices.map((choice) => (
        <Segment
          key={String(choice.value)}
          {...choice}
          isChosen={choice.value === chosen}
          onChoose={onChoose}
        />
      ))}
    </div>
  );
};
