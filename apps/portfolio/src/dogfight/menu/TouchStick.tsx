import { type FC, type PointerEvent, useCallback, useRef } from "react";
import { TOUCH_DRAG_PIXELS } from "@/access/touches";
import type { Dogfight } from "../combat/Dogfight";
import { HoldTicks } from "../haptics/TouchTicks";
import { isMeantTap } from "../input/meantTap";
import { keepTouch } from "./keepTouch";

type TouchProps = { dogfight: Dogfight };

/** How far a thumb goes from where it came down for all of the stick. */
const REACH_PIXELS = 62;

type DivPointer = PointerEvent<HTMLDivElement>;

const clamp = (value: number, least: number): number =>
  Math.min(Math.max(value, least), 1);

const hold = ({ currentTarget, pointerId }: PointerEvent): void =>
  currentTarget.setPointerCapture(pointerId);

/** Puts the ring where the thumb is. */
const placeRing = ({ currentTarget, clientX, clientY }: DivPointer): void => {
  const { left, top } = currentTarget.getBoundingClientRect();

  currentTarget.style.setProperty("--x", `${clientX - left}px`);
  currentTarget.style.setProperty("--y", `${clientY - top}px`);
};

/** Steers by the thumb, and gives a tap to the cockpit under it. */
const useStick = ({ touch, hand }: Dogfight) => {
  const isDragged = useRef(false);
  const knob = useRef<HTMLSpanElement>(null);
  const start = useRef<{ x: number; y: number; at: number } | null>(null);
  const steeredAt = useRef<number | null>(null);

  const move = useCallback(
    (right: number, down: number) => {
      touch.stick.right = right;
      touch.stick.down = down;
      if (knob.current) {
        knob.current.style.translate = `${right * REACH_PIXELS}px ${down * REACH_PIXELS}px`;
      }
    },
    [touch],
  );
  const onDown = useCallback((event: DivPointer) => {
    hold(event);
    const { clientX: x, clientY: y, timeStamp: at } = event;

    start.current = { x, y, at };
    isDragged.current = false;
    placeRing(event);
  }, []);
  const onMove = useCallback(
    ({ clientX, clientY }: PointerEvent) => {
      if (!start.current) return;

      const { x, y } = start.current;

      if (Math.hypot(clientX - x, clientY - y) > TOUCH_DRAG_PIXELS) {
        isDragged.current = true;
        // Nobody flies with their eyes on a screen
        hand.leanOut();
      }
      move(
        clamp((clientX - x) / REACH_PIXELS, -1),
        clamp((clientY - y) / REACH_PIXELS, -1),
      );
    },
    [move, hand],
  );
  const onUp = useCallback(
    ({ type, timeStamp }: PointerEvent) => {
      const place = start.current;
      const isTap =
        type === "pointerup" &&
        place !== null &&
        !isDragged.current &&
        isMeantTap({
          downAt: place.at,
          upAt: timeStamp,
          steeredAt: steeredAt.current,
        });

      start.current = null;
      move(0, 0);
      // The cockpit is under it, and a tap is meant for that
      if (isTap) hand.tap(place);
      if (isDragged.current) steeredAt.current = timeStamp;
    },
    [move, hand],
  );

  return { knob, onDown, onMove, onUp };
};

/** The stick is wherever the left thumb comes down. */
export const TouchStick: FC<TouchProps> = ({ dogfight }) => {
  const { knob, onDown, onMove, onUp } = useStick(dogfight);

  return (
    <div
      ref={keepTouch}
      className="touch-stick"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <span className="touch-ring">
        <span ref={knob} className="touch-knob" />
      </span>
      <HoldTicks />
    </div>
  );
};
