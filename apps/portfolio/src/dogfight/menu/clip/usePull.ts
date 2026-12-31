import { type PointerEvent, useCallback, useRef } from "react";
import { useEditor } from "./useEditor";

type Pull = {
  /** @param pixels To the right of where the hand took it */
  onPull: (pixels: number) => void;
  onDone: () => void;
  /** Pressed, and let go of without a pull */
  onPress?: () => void;
  /** Whether a finger can pull it too, or only scrolls by it */
  isTaken?: boolean;
};

const HOLDS_PIXELS = 4;

/** Has a hand pull something along the timeline, which waits for it meanwhile. */
export const usePull = ({ onPull, onDone, onPress, isTaken = true }: Pull) => {
  const from = useRef<number | null>(null);
  const isScroll = useRef(false);
  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      from.current = event.clientX;
      isScroll.current = event.pointerType === "touch" && !isTaken;
    },
    [isTaken],
  );
  const onPointerMove = useCallback(
    ({ clientX }: PointerEvent<HTMLElement>) => {
      if (from.current === null || isScroll.current) return;

      const pixels = clientX - from.current;
      const { isHeld } = useEditor.getState();

      if (!isHeld && Math.abs(pixels) < HOLDS_PIXELS) return;
      if (!isHeld) useEditor.setState({ isHeld: true });
      onPull(pixels);
    },
    [onPull],
  );
  const letGo = useCallback(
    ({ type }: PointerEvent<HTMLElement>) => {
      if (from.current === null) return;

      const { isHeld } = useEditor.getState();

      from.current = null;
      if (!isHeld) {
        // A finger that scrolls has it taken from it, and presses nothing
        if (type === "pointerup") onPress?.();

        return;
      }

      onDone();
      useEditor.setState({ isHeld: false });
    },
    [onDone, onPress],
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: letGo,
    onPointerCancel: letGo,
  };
};
