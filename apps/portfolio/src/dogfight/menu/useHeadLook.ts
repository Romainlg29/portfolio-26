import { TOUCH_DRAG_PIXELS } from "@/access/touches";
import { hasBoard } from "@/jet/cockpit/boardOnScreen";
import type { Point } from "@/jet/cockpit/CockpitAim";
import { type MouseEvent, type PointerEvent, useMemo } from "react";
import type { Dogfight } from "../combat/Dogfight";
import type { HeadLook } from "../combat/HeadLook";
import type { SeatHand } from "../seat/SeatHand";
import { isFlying, useDogfight } from "../combat/useDogfight";
import { commandsOn, longOf } from "../input/bindings";
import { canTakeMouse, isMouseTaken } from "../input/MouseLook";
import { useControls } from "../input/useControls";

export type LookHandlers = {
  ref: (picture: Element | null) => void;
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: (event: PointerEvent) => void;
  onPointerCancel: () => void;
  onDoubleClick: () => void;
  onContextMenu: (event: MouseEvent) => void;
};

/** A mouse goes farther than a finger for as much. */
const MOUSE_SHARE = 0.5;

/** Where in the picture a pointer is. */
export const placeOf = ({
  currentTarget,
  clientX,
  clientY,
}: PointerEvent): Point => {
  const { left, top } = currentTarget.getBoundingClientRect();

  return { x: clientX - left, y: clientY - top };
};

const isNear = ({ x, y }: Point, other: Point): boolean =>
  Math.hypot(x - other.x, y - other.y) < TOUCH_DRAG_PIXELS;

/** Whether two clicks are for nothing else: a switch, or two quick shots. */
const isSpare = (hand: SeatHand): boolean =>
  !hand.hasPressed &&
  ["Mouse0", longOf("Mouse0")].every(
    (press) => commandsOn(useControls.getState().bindings, press).length === 0,
  );

/** Turns the head as a finger, or a mouse, has moved by some pixels. */
export const pullLook = (
  head: Pick<HeadLook, "drag">,
  { right, down }: { right: number; down: number },
  isMouse = false,
): void => {
  const { isLookUpInverted, isLookAsideInverted, mouseSpeed } =
    useControls.getState();
  const share = isMouse ? MOUSE_SHARE * mouseSpeed : 1;
  // A finger pulls the picture along, and a mouse goes where to look
  const isPullingAside = isMouse === isLookAsideInverted;
  const isPullingUp = isMouse === isLookUpInverted;

  head.drag(
    right * share * (isPullingAside ? 1 : -1),
    down * share * (isPullingUp ? -1 : 1),
  );
};

/** Whether a click gives the mouse to the picture. One who only watches keeps it. */
const isMouseWanted = (pointerType: string): boolean =>
  pointerType === "mouse" &&
  isFlying() &&
  !useDogfight.getState().isOut &&
  canTakeMouse();

/** What a pointer does to a menu that is on the screen. */
const createBoardTouch = (hand: SeatHand) => {
  /** Where a press began, which a drag is not */
  let pressed: Point | null = null;

  return {
    down: (event: PointerEvent): void => {
      pressed = event.button === 0 ? placeOf(event) : null;
    },
    move: (event: PointerEvent): void => {
      const isOnKey = hand.pointAt(placeOf(event));

      event.currentTarget.classList.toggle("on-key", isOnKey);
    },
    /** Only what began on the menu is a press of it */
    up: (event: PointerEvent): void => {
      const place = placeOf(event);
      const start = pressed;

      pressed = null;
      if (start && isNear(start, place)) hand.pressAt(place);
    },
  };
};

/** How far a pointer moved. For a finger an iPhone may not say it. */
const createMovement = () => {
  /** The finger that pulls: a second one does not make it jump */
  let finger = { id: -1, x: 0, y: 0 };

  return {
    begin: ({ pointerId, clientX, clientY }: PointerEvent): void => {
      finger = { id: pointerId, x: clientX, y: clientY };
    },
    isOf: ({ pointerType, pointerId }: PointerEvent): boolean =>
      pointerType === "mouse" || pointerId === finger.id,
    of: (event: PointerEvent): Point => {
      if (event.pointerType === "mouse") {
        return { x: event.movementX, y: event.movementY };
      }

      const before = finger;

      finger = { ...before, x: event.clientX, y: event.clientY };

      return { x: finger.x - before.x, y: finger.y - before.y };
    },
  };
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
  const board = createBoardTouch(hand);
  const movement = createMovement();

  return {
    ref: (picture) => mouse.show(picture),
    onPointerDown: (event) => {
      const { currentTarget, pointerId, pointerType, button } = event;

      if (hasBoard()) {
        board.down(event);

        return;
      }
      if (isMouseTaken()) {
        if (button === 0 && isFlying()) hand.take(null);
      } else if (isMouseWanted(pointerType)) {
        mouse.take();
      } else {
        movement.begin(event);
        currentTarget.setPointerCapture(pointerId);
        if (isFlying()) hand.take(placeOf(event));
      }
    },
    onPointerMove: (event) => {
      const { currentTarget, pointerId } = event;
      const isTaken = isMouseTaken();

      if (hasBoard()) {
        board.move(event);

        return;
      }

      if (!isTaken && !currentTarget.hasPointerCapture(pointerId)) return;
      if (!movement.isOf(event)) return;

      const { x, y } = movement.of(event);

      if (hand.move(x, y)) return;
      // It never rests: the foe would be lost from sight at once
      if (isTaken && combat.head.isOnFoe) return;

      pullLook(
        combat.head,
        { right: x, down: y },
        event.pointerType === "mouse",
      );
    },
    onPointerUp: (event) => {
      if (hasBoard()) board.up(event);
      else hand.letGo();
      // No finger is left there to light what it was on
      if (event.pointerType !== "mouse") hand.pointAt(null);
    },
    onPointerCancel: () => hand.drop(),
    onDoubleClick: () => {
      if (isSpare(hand)) combat.head.center();
    },
    onContextMenu: (event) => event.preventDefault(),
  };
};

/** The same, for a component. */
export const useHeadLook = (dogfight: Dogfight): LookHandlers =>
  useMemo(() => createLookHandlers(dogfight), [dogfight]);

/** Says how to look round, while the browser has not given the mouse. */
export const useIsMouseOffered = (): boolean =>
  useDogfight(
    (state) => isFlying(state) && !state.isMouseTaken && !state.isOut,
  );
