import {
  type FC,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
} from "react";
import type { Dogfight } from "../combat/Dogfight";
import { TouchKey } from "./TouchKey";
import { pullLook } from "./useHeadLook";
import { useTouchKeys } from "./useTouchKeys";

type TouchProps = { dogfight: Dogfight };

type Thumb = { x: number; y: number; isLooking: boolean };

/** A thumb that shoots trembles: only past this does it pull the picture. */
const AIM_PIXELS = 24;

/** Fires for as long as it is held. The same thumb can then look round. */
export const GunKey: FC<TouchProps> = ({ dogfight: { touch, combat } }) => {
  const state = useTouchKeys((keys) => keys.gun);
  const rounds = useTouchKeys((keys) => keys.rounds);
  const thumb = useRef<Thumb | null>(null);

  const fire = useCallback(() => {
    touch.isFiring = true;
  }, [touch]);
  const stop = useCallback(() => {
    touch.isFiring = false;
    thumb.current = null;
  }, [touch]);

  // Paused with the thumb on it, nobody would say that it was lifted
  useEffect(() => stop, [stop]);

  const slide = useCallback(
    ({ clientX: x, clientY: y }: PointerEvent) => {
      // Without a press, as a mouse over it, it is no slide
      if (!touch.isFiring) return;

      const held = (thumb.current ??= { x, y, isLooking: false });

      if (!held.isLooking && Math.hypot(x - held.x, y - held.y) < AIM_PIXELS) {
        return;
      }
      // The first pull only says that it looks round, and does not jump
      if (held.isLooking && !combat.head.isOnFoe) {
        pullLook(combat.head, { right: x - held.x, down: y - held.y });
      }
      thumb.current = { x, y, isLooking: true };
    },
    [touch, combat],
  );

  return (
    <TouchKey
      action="gun"
      label="Gun"
      picture="gun"
      state={state}
      count={rounds}
      onPress={fire}
      onLetGo={stop}
      onSlide={slide}
    />
  );
};
