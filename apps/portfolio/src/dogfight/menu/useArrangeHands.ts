import { type PointerEvent, useMemo } from "react";
import type { Arranger } from "../hud/arrange/Arranger";
import { useArranging } from "../hud/arrange/useArranging";
import { type LookHandlers, placeOf } from "./useHeadLook";

const isArranging = (): boolean => useArranging.getState().isOn;

/** Has a pointer drag what is on the display, and not the head, for as long as it is laid out. */
export const createArrangeHandlers = (
  arranger: Arranger,
  look: LookHandlers,
): LookHandlers => ({
  ...look,
  onPointerDown: (event) => {
    if (!isArranging()) {
      look.onPointerDown(event);

      return;
    }
    if (event.button !== 0 || arranger.isHolding) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    arranger.take(placeOf(event));
    arranger.pointed = [arranger.held];
  },
  onPointerMove: (event: PointerEvent) => {
    if (!isArranging()) {
      look.onPointerMove(event);

      return;
    }

    const place = placeOf(event);
    const { currentTarget, pointerId } = event;

    const subject = arranger.held ?? arranger.at(place);

    arranger.pointed = [subject];
    currentTarget.classList.toggle(
      "on-key",
      arranger.isHolding || subject !== null,
    );
    // A second finger does not make it jump
    if (currentTarget.hasPointerCapture(pointerId)) arranger.move(place);
  },
  onPointerUp: (event) => {
    if (!isArranging()) look.onPointerUp(event);
    else if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      arranger.letGo();
      // A finger is on nothing once it is lifted
      if (event.pointerType !== "mouse") arranger.pointed = [];
    }
  },
  onPointerCancel: () => {
    arranger.letGo();
    look.onPointerCancel();
  },
  onDoubleClick: () => {
    if (!isArranging()) look.onDoubleClick();
  },
});

export const useArrangeHands = (
  arranger: Arranger,
  look: LookHandlers,
): LookHandlers =>
  useMemo(() => createArrangeHandlers(arranger, look), [arranger, look]);
