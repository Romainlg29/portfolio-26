import { type FC, useCallback } from "react";
import type { FilmNumbers, NumberKey } from "../../replay/FilmNumbers";

/** One that another writes in, a few times a second. */
export const WrittenNumber: FC<{ numbers: FilmNumbers; name: NumberKey }> = ({
  numbers,
  name,
}) => {
  const keep = useCallback(
    (element: HTMLElement | null) => numbers.keep(name, element),
    [numbers, name],
  );

  return <span ref={keep} />;
};
