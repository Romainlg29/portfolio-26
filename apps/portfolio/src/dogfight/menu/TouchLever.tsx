import { useInstance } from "@aeronautic/core/react";
import {
  type CSSProperties,
  type FC,
  type PointerEvent,
  useCallback,
  useMemo,
} from "react";
import type { Dogfight } from "../combat/Dogfight";
import { HoldTicks } from "../haptics/TouchTicks";
import { LeverGrip } from "../input/LeverGrip";
import { FULL_THROTTLE } from "../input/PilotInput";
import { DRY_SHARE, shareOfThrottle } from "../input/throttleTrack";
import { keepTouch } from "./keepTouch";
import { useTouchKeys } from "./useTouchKeys";

/** Under this the figure is not on the lit part. */
const LOW_SHARE = 0.2;

/**
 * The throttle at the edge. It goes on from where it was, wherever the thumb
 * comes down on it, and stays where it is left.
 */
export const TouchLever: FC<{ dogfight: Dogfight }> = ({
  dogfight: { combat },
}) => {
  const grip = useInstance(() => new LeverGrip(), []);
  const percent = useTouchKeys((keys) => keys.throttlePercent);

  const onDown = useCallback(
    ({ currentTarget, pointerId, clientY: y }: PointerEvent) => {
      grip.take({ pointerId, y }, combat.input.controls.throttle);
      currentTarget.setPointerCapture(pointerId);
    },
    [combat, grip],
  );
  const onMove = useCallback(
    ({ currentTarget, pointerId, clientY: y }: PointerEvent) => {
      const throttle = grip.slide({ pointerId, y }, currentTarget.clientHeight);

      if (throttle === null) return;

      combat.input.lever.share = throttle / FULL_THROTTLE;
      // The figure is read ten times a second, and the thumb is faster
      useTouchKeys.setState({ throttlePercent: Math.round(throttle * 100) });
    },
    [combat, grip],
  );
  const onUp = useCallback(
    ({ pointerId }: PointerEvent) => grip.leave(pointerId),
    [grip],
  );
  const style = useMemo(
    () =>
      ({
        "--share": shareOfThrottle(percent / 100),
        "--dry": DRY_SHARE,
      }) as CSSProperties,
    [percent],
  );
  const isReheat = percent > 100;
  const isLow = shareOfThrottle(percent / 100) < LOW_SHARE;

  return (
    <div
      ref={keepTouch}
      className="touch-lever"
      style={style}
      data-low={isLow || undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <span className="touch-way" />
      <span className="touch-grip">{isReheat ? "AB" : percent}</span>
      <HoldTicks />
    </div>
  );
};
