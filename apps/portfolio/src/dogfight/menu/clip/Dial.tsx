import {
  type CSSProperties,
  type FC,
  type KeyboardEvent,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { usePull } from "./usePull";

type DialProps = {
  name: string;
  /** Each a line on it, from the least to the most */
  values: readonly number[];
  value: number;
  /** Has a dot over it: where it is at first */
  usual: number;
  /** These have a longer line */
  isMain: (value: number) => boolean;
  tell: (value: number) => string;
  onTurn: (value: number) => void;
  onDone: () => void;
};

const APART_PIXELS = 9;

const nearest = (values: readonly number[], value: number): number => {
  let found = 0;

  values.forEach((one, i) => {
    if (Math.abs(one - value) < Math.abs(values[found]! - value)) found = i;
  });

  return found;
};

const Line: FC<{ isMain: boolean; isUsual: boolean }> = ({
  isMain,
  isUsual,
}) => (
  <i
    data-main={isMain || undefined}
    data-usual={isUsual || undefined}
    aria-hidden
  />
);

/** Has it be turned by a hand, and by the arrows. */
const useTurn = (
  at: number,
  { values, onTurn, onDone }: Pick<DialProps, "values" | "onTurn" | "onDone">,
) => {
  const from = useRef<number | null>(null);
  const turnTo = useCallback(
    (place: number) => {
      const next = Math.min(Math.max(place, 0), values.length - 1);

      if (next !== at) onTurn(values[next]!);
    },
    [values, at, onTurn],
  );
  const pull = useCallback(
    (pixels: number) => {
      from.current ??= at;
      turnTo(from.current - Math.round(pixels / APART_PIXELS));
    },
    [at, turnTo],
  );
  const done = useCallback(() => {
    from.current = null;
    onDone();
  }, [onDone]);
  const press = useCallback(
    (event: KeyboardEvent) => {
      const { key } = event;

      if (key !== "ArrowLeft" && key !== "ArrowRight") return;

      event.stopPropagation();
      turnTo(at + (key === "ArrowLeft" ? -1 : 1));
      onDone();
    },
    [at, turnTo, onDone],
  );

  return { ...usePull({ onPull: pull, onDone: done }), onKeyDown: press };
};

/** A row of lines that is turned under a mark, as for the light of a photo on a phone. */
export const Dial: FC<DialProps> = ({
  name,
  values,
  value,
  usual,
  isMain,
  tell,
  onTurn,
  onDone,
}) => {
  const at = nearest(values, value);
  const hand = useTurn(at, { values, onTurn, onDone });
  const style = useMemo(
    () => ({ "--turned": `${-at * APART_PIXELS}px` }) as CSSProperties,
    [at],
  );

  return (
    <div
      role="slider"
      tabIndex={0}
      className="cut-dial"
      aria-label={name}
      aria-valuemin={values[0]}
      aria-valuemax={values.at(-1)}
      aria-valuenow={value}
      aria-valuetext={tell(value)}
      {...hand}
    >
      <span style={style}>
        {values.map((one) => (
          <Line key={one} isMain={isMain(one)} isUsual={one === usual} />
        ))}
      </span>
    </div>
  );
};
