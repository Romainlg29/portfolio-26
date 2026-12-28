import {
  type CSSProperties,
  type FC,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
} from "react";
import type { Dogfight } from "../combat/Dogfight";
import { FULL_THROTTLE } from "../input/PilotInput";
import {
  DRY_SHARE,
  shareOfThrottle,
  slideThrottle,
} from "../input/throttleTrack";
import { useTouchKeys } from "./useTouchKeys";

type Grip = { pointerId: number; from: number; y: number };

/**
 * The throttle at the edge. It goes on from where it was, wherever the thumb
 * comes down on it, and stays where it is left.
 */
export const TouchLever: FC<{ dogfight: Dogfight }> = ({
  dogfight: { combat },
}) => {
  const grip = useRef<Grip | null>(null);
  const percent = useTouchKeys((keys) => keys.throttlePercent);

  const onDown = useCallback(
    ({ currentTarget, pointerId, clientY }: PointerEvent) => {
      if (grip.current) return;

      currentTarget.setPointerCapture(pointerId);
      grip.current = {
        pointerId,
        from: combat.input.controls.throttle,
        y: clientY,
      };
    },
    [combat],
  );
  const onMove = useCallback(
    ({ currentTarget, pointerId, clientY }: PointerEvent) => {
      const held = grip.current;

      if (held?.pointerId !== pointerId) return;

      const throttle = slideThrottle({
        from: held.from,
        upPixels: held.y - clientY,
        lengthPixels: currentTarget.clientHeight,
      });

      combat.input.lever.share = throttle / FULL_THROTTLE;
      // The figure is read ten times a second, and the thumb is faster
      useTouchKeys.setState({ throttlePercent: Math.round(throttle * 100) });
    },
    [combat],
  );
  const onUp = useCallback(({ pointerId }: PointerEvent) => {
    if (grip.current?.pointerId === pointerId) grip.current = null;
  }, []);
  const style = useMemo(
    () =>
      ({
        "--share": shareOfThrottle(percent / 100),
        "--dry": DRY_SHARE,
      }) as CSSProperties,
    [percent],
  );
  const isReheat = percent > 100;

  return (
    <div
      className="touch-lever"
      style={style}
      data-reheat={isReheat || undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <span className="touch-way" />
      <span className="touch-grip">{isReheat ? "AB" : percent}</span>
    </div>
  );
};
