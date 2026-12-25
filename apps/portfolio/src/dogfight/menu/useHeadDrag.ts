import { type MouseEvent, type PointerEvent, useMemo } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useControls } from "../input/useControls";

type DragHandlers = {
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (event: MouseEvent) => void;
};

/**
 * A drag on the picture turns the pilot's head, and two clicks bring it back.
 * A mouse does so with the button, or the key, that looking round is on.
 */
export const useHeadDrag = ({ combat, keyboard }: Dogfight): DragHandlers =>
  useMemo(
    () => ({
      onPointerDown: ({ currentTarget, pointerId }) =>
        currentTarget.setPointerCapture(pointerId),
      onPointerMove: (event) => {
        const { currentTarget, pointerId, pointerType } = event;
        const isLooking =
          pointerType === "mouse"
            ? keyboard.isHeld("lookRound")
            : currentTarget.hasPointerCapture(pointerId);

        if (!isLooking) return;

        const { isLookUpInverted, isLookAsideInverted } =
          useControls.getState();

        combat.head.drag(
          event.movementX * (isLookAsideInverted ? -1 : 1),
          event.movementY * (isLookUpInverted ? -1 : 1),
        );
      },
      onDoubleClick: () => {
        const { lookRound } = useControls.getState().bindings;

        // Else two quick shots would do it
        if (lookRound.includes("Mouse0")) combat.head.center();
      },
      onContextMenu: (event) => event.preventDefault(),
    }),
    [combat, keyboard],
  );
