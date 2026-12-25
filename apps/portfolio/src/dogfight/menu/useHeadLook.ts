import { type MouseEvent, type PointerEvent, useMemo } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { isFlying, useDogfight } from "../combat/useDogfight";
import { commandOn } from "../input/bindings";
import { canTakeMouse, isMouseTaken } from "../input/MouseLook";
import { useControls } from "../input/useControls";

type LookHandlers = {
  ref: (picture: Element | null) => void;
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (event: MouseEvent) => void;
};

/** A mouse goes farther than a finger for as much. */
const MOUSE_SHARE = 0.5;

/**
 * Turns the pilot's head. In a fight a click gives the mouse to the picture,
 * and to move it is then enough. A finger drags, and so does a mouse that is
 * not taken. Two clicks bring the head back.
 */
export const useHeadLook = ({ combat, mouse }: Dogfight): LookHandlers =>
  useMemo(
    () => ({
      ref: (picture) => mouse.show(picture),
      onPointerDown: ({ currentTarget, pointerId, pointerType }) => {
        if (isMouseTaken()) return;
        if (pointerType === "mouse" && isFlying() && canTakeMouse()) {
          mouse.take();
        } else {
          currentTarget.setPointerCapture(pointerId);
        }
      },
      onPointerMove: (event) => {
        const { currentTarget, pointerId, movementX, movementY } = event;
        const isTaken = isMouseTaken();

        if (!isTaken && !currentTarget.hasPointerCapture(pointerId)) return;
        // It never rests: the foe would be lost from sight at once
        if (isTaken && combat.head.isOnFoe) return;

        const { isLookUpInverted, isLookAsideInverted, mouseSpeed } =
          useControls.getState();
        const isMouse = event.pointerType === "mouse";
        const share = isMouse ? MOUSE_SHARE * mouseSpeed : 1;
        // A finger pulls the picture along, and a mouse goes where to look
        const isPulling = isMouse === isLookAsideInverted;

        combat.head.drag(
          movementX * share * (isPulling ? 1 : -1),
          movementY * share * (isLookUpInverted ? -1 : 1),
        );
      },
      onDoubleClick: () => {
        const { bindings } = useControls.getState();

        // Else two quick shots would do it
        if (commandOn(bindings, "Mouse0") === null) combat.head.center();
      },
      onContextMenu: (event) => event.preventDefault(),
    }),
    [combat, mouse],
  );

/** Says how to look round, while the browser has not given the mouse. */
export const useIsMouseOffered = (): boolean =>
  useDogfight((state) => isFlying(state) && !state.isMouseTaken);
