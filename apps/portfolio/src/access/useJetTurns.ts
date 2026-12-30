import { useEffect } from "react";
import { useJetSide } from "@/camera/jetSide";
import { sideAfter, turnOfDrag } from "./jetTurns";

/** Goes to the next side of the jet, one way round it or the other. */
export const turnRound = (step: 1 | -1): void => {
  const { side, lookAt } = useJetSide.getState();

  lookAt(sideAfter(side, step));
};

const STEPS = new Map<string, 1 | -1>([
  ["ArrowRight", 1],
  ["ArrowLeft", -1],
]);

/** What moves by the arrows itself, or is a choice laid over the jet. */
const OTHERS = "input, select, textarea, [role=dialog]";

/** Goes round by an arrow, unless something else has already used the key. */
export const turnByKey = (event: KeyboardEvent): void => {
  const step = STEPS.get(event.key);
  const target = event.target as Element | null;

  // The tabs of the sides have already gone to the next one
  if (event.defaultPrevented) return;
  if (step === undefined || target?.closest?.(OTHERS)) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  turnRound(step);
  event.preventDefault();
};

/** Turns once for each drag, as soon as it is one. */
const followDrags = (): (() => void) => {
  let held: { id: number; x: number; y: number } | null = null;

  const onDown = ({
    target,
    isPrimary,
    pointerId,
    button,
    clientX,
    clientY,
  }: PointerEvent) => {
    const isOnPicture = (target as Element | null)?.localName === "canvas";

    // A second finger is a pinch, and no turn
    held =
      isPrimary && button === 0 && isOnPicture
        ? { id: pointerId, x: clientX, y: clientY }
        : null;
  };
  const onMove = ({ pointerId, clientX, clientY }: PointerEvent) => {
    if (held?.id !== pointerId) return;

    const step = turnOfDrag(clientX - held.x, clientY - held.y);

    if (step === null) return;

    held = null;
    turnRound(step);
  };
  const letGo = () => {
    held = null;
  };

  addEventListener("pointerdown", onDown);
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("pointerup", letGo);
  addEventListener("pointercancel", letGo);

  return () => {
    removeEventListener("pointerdown", onDown);
    removeEventListener("pointermove", onMove);
    removeEventListener("pointerup", letGo);
    removeEventListener("pointercancel", letGo);
  };
};

/** Beside the jet, a drag sideways or an arrow key goes round it. */
export const useJetTurns = (isAtJet: boolean): void => {
  useEffect(() => {
    if (!isAtJet) return;

    const stopFollowing = followDrags();

    addEventListener("keydown", turnByKey);

    return () => {
      stopFollowing();
      removeEventListener("keydown", turnByKey);
    };
  }, [isAtJet]);
};
