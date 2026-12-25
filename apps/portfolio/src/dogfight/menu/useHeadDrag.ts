import { type PointerEvent, useMemo } from "react";
import type { HeadLook } from "../combat/HeadLook";

type DragHandlers = {
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onDoubleClick: () => void;
};

/** A drag on the picture turns the pilot's head, and two clicks bring it back. */
export const useHeadDrag = (head: HeadLook): DragHandlers =>
  useMemo(
    () => ({
      onPointerDown: ({ currentTarget, pointerId }) =>
        currentTarget.setPointerCapture(pointerId),
      onPointerMove: ({ currentTarget, pointerId, movementX, movementY }) => {
        if (currentTarget.hasPointerCapture(pointerId)) {
          head.drag(movementX, movementY);
        }
      },
      onDoubleClick: () => head.center(),
    }),
    [head],
  );
