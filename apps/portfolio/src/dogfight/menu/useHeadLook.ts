import { type MouseEvent, type PointerEvent, useMemo } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { isFlying, useDogfight } from "../combat/useDogfight";
import { commandsOn } from "../input/bindings";
import { canTakeMouse, isMouseTaken } from "../input/MouseLook";
import { useControls } from "../input/useControls";

type LookHandlers = {
  ref: (picture: Element | null) => void;
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onDoubleClick: () => void;
  onContextMenu: (event: MouseEvent) => void;
};

/** A mouse goes farther than a finger for as much. */
const MOUSE_SHARE = 0.5;

/** Where in the picture a pointer is. */
const placeOf = ({ currentTarget, clientX, clientY }: PointerEvent) => {
  const { left, top } = currentTarget.getBoundingClientRect();

  return { x: clientX - left, y: clientY - top };
};

/**
 * Turns the pilot's head. In a fight a click gives the mouse to the picture,
 * and to move it is then enough. A finger drags, and so does a mouse that is
 * not taken. Two clicks bring the head back.
 */
export const createLookHandlers = ({
  combat,
  mouse,
  hand,
}: Dogfight): LookHandlers => {
  /** The finger that pulls: a second one does not make it jump */
  let finger = { id: -1, x: 0, y: 0 };

  /** How far a pointer moved. For a finger an iPhone may not say it. */
  const movementOf = (event: PointerEvent): { x: number; y: number } => {
    if (event.pointerType === "mouse") {
      return { x: event.movementX, y: event.movementY };
    }

    const before = finger;

    finger = { ...before, x: event.clientX, y: event.clientY };

    return { x: finger.x - before.x, y: finger.y - before.y };
  };

  return {
    ref: (picture) => mouse.show(picture),
    onPointerDown: (event) => {
      const { currentTarget, pointerId, pointerType, button } = event;

      if (isMouseTaken()) {
        if (button === 0 && isFlying()) hand.take(null);

        return;
      }
      if (pointerType === "mouse" && isFlying() && canTakeMouse()) {
        mouse.take();
      } else {
        finger = { id: pointerId, x: event.clientX, y: event.clientY };
        currentTarget.setPointerCapture(pointerId);
        if (isFlying()) hand.take(placeOf(event));
      }
    },
    onPointerMove: (event) => {
      const { currentTarget, pointerId } = event;
      const isTaken = isMouseTaken();

      if (!isTaken && !currentTarget.hasPointerCapture(pointerId)) return;
      if (event.pointerType !== "mouse" && pointerId !== finger.id) return;

      const { x, y } = movementOf(event);

      if (hand.move(x, y)) return;
      // It never rests: the foe would be lost from sight at once
      if (isTaken && combat.head.isOnFoe) return;

      const { isLookUpInverted, isLookAsideInverted, mouseSpeed } =
        useControls.getState();
      const isMouse = event.pointerType === "mouse";
      const share = isMouse ? MOUSE_SHARE * mouseSpeed : 1;
      // A finger pulls the picture along, and a mouse goes where to look
      const isPullingAside = isMouse === isLookAsideInverted;
      const isPullingUp = isMouse === isLookUpInverted;

      combat.head.drag(
        x * share * (isPullingAside ? 1 : -1),
        y * share * (isPullingUp ? -1 : 1),
      );
    },
    onPointerUp: () => hand.letGo(),
    onPointerCancel: () => hand.drop(),
    onDoubleClick: () => {
      // Two presses of a switch are for the switch
      if (hand.hasPressed) return;

      const { bindings } = useControls.getState();

      // Else two quick shots would do it
      if (commandsOn(bindings, "Mouse0").length === 0) combat.head.center();
    },
    onContextMenu: (event) => event.preventDefault(),
  };
};

/** The same, for a component. */
export const useHeadLook = (dogfight: Dogfight): LookHandlers =>
  useMemo(() => createLookHandlers(dogfight), [dogfight]);

/** Says how to look round, while the browser has not given the mouse. */
export const useIsMouseOffered = (): boolean =>
  useDogfight((state) => isFlying(state) && !state.isMouseTaken);
