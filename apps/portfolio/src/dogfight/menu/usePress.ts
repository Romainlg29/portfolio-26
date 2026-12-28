import { type MouseEvent, useCallback } from "react";

/**
 * A press that works while the other thumb holds the stick: a second finger
 * makes no click. A keyboard's click says so by counting none.
 */
export const usePress = (act: () => void) => {
  const onClick = useCallback(
    ({ detail }: MouseEvent) => {
      if (detail === 0) act();
    },
    [act],
  );

  return { onPointerDown: act, onClick };
};
