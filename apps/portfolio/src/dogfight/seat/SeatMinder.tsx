import { useFrame } from "@react-three/fiber";
import { type FC, useRef } from "react";
import { followLimiter, followRadar } from "@/jet/cockpit/flyingActions";
import type { Dogfight } from "../combat/Dogfight";
import { isFlying } from "../combat/useDogfight";
import { isMouseTaken } from "../input/MouseLook";

/** How often what is looked at is searched for: a hand is no faster. */
const LOOK_SECONDS = 0.08;
export const SEAT_CURSOR = "seat-cursor";
const CURSOR_SELECTOR = "#seat-cursor";

/** Shows what a click would press, while the mouse turns the head. */
export const SeatMinder: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const passed = useRef(0);

  useFrame((_state, seconds) => {
    passed.current += seconds;
    if (passed.current < LOOK_SECONDS) return;

    const cursor = document.querySelector<HTMLElement>(CURSOR_SELECTOR);
    const isLooking = isMouseTaken() && isFlying();
    const isOver = isLooking && dogfight.hand.lookAhead();

    passed.current = 0;
    followRadar();
    followLimiter();
    if (!isLooking && cursor?.hidden === false) dogfight.hand.lookAway();
    if (cursor) cursor.hidden = !isOver;
  });

  return null;
};
