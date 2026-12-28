import { useMemo, useRef } from "react";
import { type PressAt, pressHandlers, type Touched } from "./presses";

/**
 * Presses a key once, by a finger, a mouse or a keyboard, and while another
 * finger is held elsewhere. What opens a page under the finger waits for the
 * lift, and so does what the browser only allows then.
 */
export const usePress = (act: () => void, pressAt: PressAt = "down") => {
  const touched = useRef<Touched>({ at: -Infinity, isHeld: false });

  return useMemo(
    () => pressHandlers(act, touched.current, pressAt),
    [act, pressAt],
  );
};
